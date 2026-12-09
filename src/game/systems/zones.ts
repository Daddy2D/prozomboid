import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type Collider,
  type EnemyTag,
  type Health,
  type Transform,
  type Zone,
} from '@/game/components';
import type { SimContext } from '@/game/context';
import { damageEnemy } from './combat';

const zoneScratch: Entity[] = [];
const enemyScratch: Entity[] = [];

/**
 * Updates boss hazard zones. The Druid's plants slow the player while inside,
 * expire on TTL and leave a short safe window before the next cast.
 */
export function zoneSystem(ctx: SimContext, dt: number): void {
  const { world, run } = ctx;
  const zones = world.queryInto(Comp.Zone | Comp.Transform, zoneScratch);
  if (zones.length === 0) {
    if (run.time >= run.slowUntil) run.slowFactor = 1;
    return;
  }

  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  const playerCollider = world.get<Collider>(run.player, Comp.Collider);
  const playerRadius = playerCollider?.radius ?? 14;
  const playerHealth = world.get<Health>(run.player, Comp.Health);

  run.slowFactor = 1;

  for (const entity of zones) {
    const zone = world.get<Zone>(entity, Comp.Zone);
    const transform = world.get<Transform>(entity, Comp.Transform);
    if (!zone || !transform) continue;

    zone.ttl -= dt;
    if (zone.ttl <= 0) {
      world.destroy(entity);
      continue;
    }

    if (playerTransform) {
      const dx = playerTransform.x - transform.x;
      const dy = playerTransform.y - transform.y;
      const reach = zone.radius + playerRadius;
      if (dx * dx + dy * dy <= reach * reach) {
        run.slowFactor = Math.min(run.slowFactor, zone.slowFactor);
        run.slowUntil = Math.max(run.slowUntil, run.time + 0.15);
        if (zone.healPerSecond && playerHealth) {
          playerHealth.hp = Math.min(
            playerHealth.maxHp,
            playerHealth.hp + zone.healPerSecond * run.stats.healMul * dt,
          );
        }
      }
    }

    if (
      (zone.damagePerSecond && zone.damagePerSecond > 0) ||
      zone.enemySlowFactor !== undefined
    ) {
      const enemies = ctx.spatial.queryInto(
        transform.x,
        transform.y,
        zone.radius + 30,
        enemyScratch,
      );
      for (const enemy of enemies) {
        if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;
        const enemyTransform = world.get<Transform>(enemy, Comp.Transform);
        const collider = world.get<Collider>(enemy, Comp.Collider);
        if (!enemyTransform || !collider) continue;
        const dx = enemyTransform.x - transform.x;
        const dy = enemyTransform.y - transform.y;
        const reach = zone.radius + collider.radius;
        if (dx * dx + dy * dy > reach * reach) continue;

        const tag = world.get<EnemyTag>(enemy, Comp.EnemyTag);
        if (tag && zone.enemySlowFactor !== undefined) {
          tag.slowFactor = Math.min(tag.slowFactor, zone.enemySlowFactor);
          tag.slowUntil = Math.max(tag.slowUntil, run.time + 0.2);
        }
        if (zone.damagePerSecond && zone.damagePerSecond > 0) {
          damageEnemy(
            ctx,
            enemy,
            zone.damagePerSecond * dt,
            enemyTransform.x,
            enemyTransform.y,
            'ability',
            true,
            'class',
          );
        }
      }
    }
  }
}
