import { COLORS, PICKUP, PLAYER } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type Health,
  type Pickup,
  type Renderable,
  type Transform,
} from '@/game/components';
import { pickupRenderRadius } from '@/game/EntityFactory';
import type { SimContext } from '@/game/context';

const pickupScratch: Entity[] = [];
const mergeScratch: Entity[] = [];
const pickupGroups = new Map<number, Entity[]>();

function cellKey(x: number, y: number): number {
  const cellX = Math.floor(x / PICKUP.mergeCell) + 32768;
  const cellY = Math.floor(y / PICKUP.mergeCell) + 32768;
  return (cellX << 16) | cellY;
}

/**
 * Collapses dense XP piles into larger gems. Values are preserved, so this is
 * purely a readability and entity-count valve, not a change to progression.
 */
function mergeCrowdedPickups(ctx: SimContext): void {
  const { world, pools } = ctx;
  const pickups = world.queryInto(Comp.Pickup | Comp.Transform, mergeScratch);
  if (pickups.length <= PICKUP.maxGround) return;

  pickupGroups.clear();
  for (const entity of pickups) {
    const pickup = world.get<Pickup>(entity, Comp.Pickup);
    const transform = world.get<Transform>(entity, Comp.Transform);
    if (!pickup || !transform || pickup.kind !== 'xp') continue;
    const key = cellKey(transform.x, transform.y);
    const group = pickupGroups.get(key);
    if (group) group.push(entity);
    else pickupGroups.set(key, [entity]);
  }

  for (const group of pickupGroups.values()) {
    if (group.length < 2) continue;

    let total = 0;
    let weightedX = 0;
    let weightedY = 0;
    for (const entity of group) {
      const pickup = world.get<Pickup>(entity, Comp.Pickup);
      const transform = world.get<Transform>(entity, Comp.Transform);
      if (!pickup || !transform) continue;
      total += pickup.value;
      weightedX += transform.x * pickup.value;
      weightedY += transform.y * pickup.value;
    }
    if (total <= 0) continue;

    const survivor = group[0];
    const survivorPickup = world.get<Pickup>(survivor, Comp.Pickup);
    const survivorTransform = world.get<Transform>(survivor, Comp.Transform);
    if (!survivorPickup || !survivorTransform) continue;

    survivorPickup.value = total;
    survivorTransform.x = weightedX / total;
    survivorTransform.y = weightedY / total;
    survivorTransform.px = survivorTransform.x;
    survivorTransform.py = survivorTransform.y;
    const renderable = world.get<Renderable>(survivor, Comp.Renderable);
    if (renderable) renderable.radius = pickupRenderRadius('xp', total);

    for (let index = 1; index < group.length; index += 1) {
      pools.releasePickup(group[index]);
    }
  }
}

/** Collects XP gems and health drops that reached the player. */
export function pickupSystem(ctx: SimContext): void {
  const { world, run, effects, pools, events, rareDrops } = ctx;
  mergeCrowdedPickups(ctx);

  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return;

  const collectRadius = PLAYER.radius + 9;
  const collectRadiusSq = collectRadius * collectRadius;
  const pickups = world.queryInto(Comp.Pickup | Comp.Transform, pickupScratch);

  for (const entity of pickups) {
    const transform = world.get<Transform>(entity, Comp.Transform);
    const pickup = world.get<Pickup>(entity, Comp.Pickup);
    if (!transform || !pickup) continue;

    const dx = transform.x - playerTransform.x;
    const dy = transform.y - playerTransform.y;
    if (dx * dx + dy * dy > collectRadiusSq) continue;

    if (pickup.kind === 'cache') {
      if (pickup.locked) continue;
      rareDrops.collect(ctx);
      pools.releasePickup(entity);
      continue;
    }

    if (pickup.kind === 'xp') {
      run.addXp(pickup.value);
      effects.text(transform.x, transform.y - 10, `+${Math.round(pickup.value)}`, COLORS.xp, 12);
      effects.hit(transform.x, transform.y, COLORS.xp, 4);
      events.emit({ type: 'pickup', x: transform.x, y: transform.y });
    } else {
      const health = world.get<Health>(run.player, Comp.Health);
      if (health) {
        const heal = Math.max(
          1,
          Math.round(health.maxHp * pickup.value * run.stats.healMul),
        );
        health.hp = Math.min(health.maxHp, health.hp + heal);
        run.healingDone += heal;
        effects.text(transform.x, transform.y - 12, `+${heal} HP`, COLORS.health, 14);
      }
      effects.hit(transform.x, transform.y, COLORS.health, 5);
      events.emit({ type: 'heal', x: transform.x, y: transform.y });
    }

    pools.releasePickup(entity);
  }
}
