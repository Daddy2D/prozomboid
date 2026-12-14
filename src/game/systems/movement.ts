import { PICKUP, PLAYER, RARE_DROP } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type Collider,
  type EnemyTag,
  type Pickup,
  type PlayerTag,
  type Transform,
  type Velocity,
} from '@/game/components';
import type { SimContext } from '@/game/context';
import type { RunState } from '@/game/RunState';
import { edgeSlowAt } from '@/game/world';

/** Reused query buffer to avoid per-enemy allocations in the hot loop. */
const neighbors: Entity[] = [];
const enemyScratch: Entity[] = [];
const pickupScratch: Entity[] = [];
const movingScratch: Entity[] = [];

/**
 * Drives player input, enemy pursuit + soft separation, pickup magnetism and
 * finally integrates every Transform+Velocity pair.
 *
 * Uses the broadphase snapshot built at the start of the tick, which is fine
 * for steering (one tick of positional lag is invisible).
 */
export function movementSystem(
  ctx: SimContext,
  inputX: number,
  inputY: number,
  dt: number,
): void {
  const { world, run, spatial, city } = ctx;

  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  const playerTag = world.get<PlayerTag>(run.player, Comp.PlayerTag);
  const playerVelocity = world.get<Velocity>(run.player, Comp.Velocity);

  if (playerTransform && playerTag && playerVelocity) {
    const slow = run.time < run.slowUntil ? run.slowFactor : 1;
    const water = city.isWater(playerTransform.x, playerTransform.y) ? 0.5 : 1;
    const edge = edgeSlowAt(playerTransform.x, playerTransform.y);
    const speed =
      playerTag.speed * run.stats.speedMul * slow * water * edge;
    playerVelocity.x = inputX * speed;
    playerVelocity.y = inputY * speed;
    if (inputX !== 0) run.facingX = Math.sign(inputX);
    if (run.time < run.knockbackUntil) {
      const strength = Math.max(
        0,
        (run.knockbackUntil - run.time) / run.knockbackDuration,
      );
      playerVelocity.x += run.knockbackX * strength;
      playerVelocity.y += run.knockbackY * strength;
    }
  }

  const enemies = world.queryInto(Comp.EnemyTag | Comp.Transform | Comp.Velocity, enemyScratch);
  for (const entity of enemies) {
    const transform = world.require<Transform>(entity, Comp.Transform);
    const velocity = world.require<Velocity>(entity, Comp.Velocity);
    const tag = world.require<EnemyTag>(entity, Comp.EnemyTag);

    if (tag.flash > 0) tag.flash = Math.max(0, tag.flash - dt);

    // Boss velocity is owned by bossSystem (dormant, charge, telegraph...).
    if (world.has(entity, Comp.BossTag)) continue;

    if (!playerTransform) {
      velocity.x = 0;
      velocity.y = 0;
      continue;
    }

    const decoy = run.classState.decoy;
    const targetX = decoy ? decoy.x : playerTransform.x;
    const targetY = decoy ? decoy.y : playerTransform.y;
    const dx = targetX - transform.x;
    const dy = targetY - transform.y;
    const distance = Math.hypot(dx, dy) || 1;
    const biomeBonus = run.biome === 'cemetery' ? 1.08 : 1;
    const water = city.isWater(transform.x, transform.y) ? 0.5 : 1;
    const edge = edgeSlowAt(transform.x, transform.y);
    let moveSpeed =
      tag.speed *
      run.enemySpeedMul *
      run.stageEnemySpeedMul *
      biomeBonus *
      water *
      edge;
    if (tag.ability === 'phase' && run.time < tag.specialUntil) {
      moveSpeed *= 0.35;
    } else if (tag.ability === 'burst' && run.time < tag.specialUntil) {
      moveSpeed *= 2.5;
    }
    if (run.time < tag.slowUntil) {
      moveSpeed *= tag.slowFactor;
    } else {
      tag.slowFactor = 1;
    }
    let vx = (dx / distance) * moveSpeed;
    let vy = (dy / distance) * moveSpeed;

    if (tag.behavior === 'spitter') {
      const attackRange = tag.attackRange * run.enemyAttackRangeMul;
      if (distance < attackRange * 0.6) {
        vx = (-dx / distance) * moveSpeed;
        vy = (-dy / distance) * moveSpeed;
      } else if (distance < attackRange * 0.9) {
        vx = 0;
        vy = 0;
      }
    }

    const collider = world.get<Collider>(entity, Comp.Collider);
    const radius = collider?.radius ?? 12;
    spatial.queryInto(transform.x, transform.y, radius * 2 + 12, neighbors);

    let pushX = 0;
    let pushY = 0;
    for (const other of neighbors) {
      if (other === entity) continue;
      const otherTransform = world.get<Transform>(other, Comp.Transform);
      const otherCollider = world.get<Collider>(other, Comp.Collider);
      if (!otherTransform || !otherCollider) continue;

      const offsetX = transform.x - otherTransform.x;
      const offsetY = transform.y - otherTransform.y;
      const distanceSq = offsetX * offsetX + offsetY * offsetY;
      const minDistance = (radius + otherCollider.radius) * 0.85;
      if (distanceSq <= 0.0001 || distanceSq >= minDistance * minDistance) continue;

      const offsetLength = Math.sqrt(distanceSq);
      const strength = 1 - offsetLength / minDistance;
      pushX += (offsetX / offsetLength) * strength;
      pushY += (offsetY / offsetLength) * strength;
    }

    velocity.x = vx + pushX * tag.speed * 0.9;
    velocity.y = vy + pushY * tag.speed * 0.9;
    if (run.time < tag.knockbackUntil) {
      const strength = Math.max(
        0,
        (tag.knockbackUntil - run.time) / 0.3,
      );
      velocity.x += tag.knockbackX * strength;
      velocity.y += tag.knockbackY * strength;
    }

    // Simple wall following: if the direct path is blocked by a building,
    // blend into a tangent so zombies slide around corners instead of piling
    // up against the middle of a wall.
    const desiredSpeed = Math.hypot(velocity.x, velocity.y);
    if (desiredSpeed > 0.001) {
      const dirX = velocity.x / desiredSpeed;
      const dirY = velocity.y / desiredSpeed;
      const lookAhead = radius + 30;
      if (city.overlaps(transform.x + dirX * lookAhead, transform.y + dirY * lookAhead, radius * 0.85)) {
        for (let side = -1; side <= 1; side += 2) {
          let tangentX = dirX * 0.45 - dirY * side;
          let tangentY = dirY * 0.45 + dirX * side;
          const tangentLength = Math.hypot(tangentX, tangentY) || 1;
          tangentX /= tangentLength;
          tangentY /= tangentLength;
          if (
            !city.overlaps(
              transform.x + tangentX * lookAhead,
              transform.y + tangentY * lookAhead,
              radius * 0.85,
            )
          ) {
            velocity.x = tangentX * desiredSpeed;
            velocity.y = tangentY * desiredSpeed;
            break;
          }
        }
      }
    }
  }

  if (playerTransform) {
    const pickups = world.queryInto(Comp.Pickup | Comp.Transform | Comp.Velocity, pickupScratch);
    const magnetRadius =
      (playerTag?.pickupRadius ?? PLAYER.pickupRadius) * run.stats.magnetMul;
    const magnetRadiusSq = magnetRadius * magnetRadius;

    const vacuum = run.time < run.xpVacuumUntil;
    for (const entity of pickups) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      const velocity = world.get<Velocity>(entity, Comp.Velocity);
      const pickup = world.get<Pickup>(entity, Comp.Pickup);
      if (!transform || !velocity || !pickup) continue;

      if (pickup.kind === 'cache') {
        velocity.x = 0;
        velocity.y = 0;
        continue;
      }

      const dx = playerTransform.x - transform.x;
      const dy = playerTransform.y - transform.y;
      const distanceSq = dx * dx + dy * dy;
      const pulled =
        distanceSq > 0.0001 &&
        (vacuum && pickup.kind === 'xp' ? true : distanceSq <= magnetRadiusSq);
      if (pulled) {
        const distance = Math.sqrt(distanceSq);
        const remaining = Math.max(0.08, run.xpVacuumUntil - run.time);
        const speed = vacuum
          ? Math.max(RARE_DROP.vacuumSpeed, (distance / remaining) * 1.05)
          : PICKUP.magnetSpeed;
        velocity.x = (dx / distance) * speed;
        velocity.y = (dy / distance) * speed;
      } else {
        velocity.x = 0;
        velocity.y = 0;
      }
    }
  }

  // Integrate last so every system above sees a consistent pre-move snapshot.
  const moving = world.queryInto(Comp.Transform | Comp.Velocity, movingScratch);
  for (const entity of moving) {
    const transform = world.require<Transform>(entity, Comp.Transform);
    const velocity = world.require<Velocity>(entity, Comp.Velocity);

    transform.px = transform.x;
    transform.py = transform.y;

    const isPlayer = world.has(entity, Comp.PlayerTag);
    const solid = isPlayer || world.has(entity, Comp.EnemyTag);
    if (solid) {
      const radius = world.get<Collider>(entity, Comp.Collider)?.radius ?? 12;
      const moved = city.moveCircle(
        transform.x,
        transform.y,
        velocity.x * dt,
        velocity.y * dt,
        radius,
        isPlayer ? 'player' : 'solid',
      );
      const isBoss = world.has(entity, Comp.BossTag);
      if (
        !isBoss &&
        run.classState.walls.length > 0 &&
        wallBlocks(run, moved.x, moved.y, radius)
      ) {
        transform.x = transform.px;
        transform.y = transform.py;
      } else {
        transform.x = moved.x;
        transform.y = moved.y;
      }
    } else {
      transform.x += velocity.x * dt;
      transform.y += velocity.y * dt;
    }

    if (velocity.x !== 0 || velocity.y !== 0) {
      transform.rot = Math.atan2(velocity.y, velocity.x);
    }
  }
}

function distanceToSegment(
  x: number,
  y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq <= 0.0001) return Math.hypot(x - x1, y - y1);
  const t = Math.max(
    0,
    Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSq),
  );
  return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
}

function wallBlocks(
  run: RunState,
  x: number,
  y: number,
  radius: number,
): boolean {
  for (const wall of run.classState.walls) {
    if (run.time >= wall.until) continue;
    if (
      distanceToSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2) <
      radius + 9
    ) {
      return true;
    }
  }
  return false;
}
