import { WORLD } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import { Comp, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import {
  clampToWorld,
  distanceFromCenter,
  edgeDepthAt,
} from '@/game/world';
import { damagePlayer } from './combat';

const enemyScratch: Entity[] = [];

/**
 * Keeps the player and all enemies inside the circular world and runs the
 * soft contaminated perimeter: slowdown (in movement), damage, camera shake
 * and an entry warning event.
 */
export function worldBoundsSystem(ctx: SimContext): void {
  const { run, world } = ctx;
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return;

  const distance = distanceFromCenter(
    playerTransform.x,
    playerTransform.y,
  );
  run.edgeDepth = edgeDepthAt(playerTransform.x, playerTransform.y);
  run.edgeActive = run.edgeDepth > 0;

  if (distance > WORLD.radius) {
    const clamped = clampToWorld(playerTransform.x, playerTransform.y);
    playerTransform.x = clamped.x;
    playerTransform.y = clamped.y;
  }
  const finalDistance = distanceFromCenter(
    playerTransform.x,
    playerTransform.y,
  );
  run.edgeSafeDistance = Math.max(
    0,
    finalDistance - (WORLD.radius - WORLD.edgeWidth),
  );

  if (run.edgeActive) {
    if (run.time >= run.edgeDamageAt) {
      run.edgeDamageAt = run.time + WORLD.edgeDamageInterval;
      damagePlayer(ctx, WORLD.edgeDamage);
    }
    run.shake = Math.max(run.shake, 0.12 + run.edgeDepth * 0.18);
    if (!run.edgeWasActive) {
      ctx.events.emit({
        type: 'edgeWarning',
        message: 'Заражённый периметр. Вернись в город.',
      });
    }
  } else {
    run.edgeDamageAt = 0;
  }
  run.edgeWasActive = run.edgeActive;

  const enemies = world.queryInto(
    Comp.EnemyTag | Comp.Transform,
    enemyScratch,
  );
  for (const enemy of enemies) {
    const transform = world.get<Transform>(enemy, Comp.Transform);
    if (!transform) continue;
    if (distanceFromCenter(transform.x, transform.y) <= WORLD.radius) {
      continue;
    }
    const clamped = clampToWorld(transform.x, transform.y);
    transform.x = clamped.x;
    transform.y = clamped.y;
  }
}
