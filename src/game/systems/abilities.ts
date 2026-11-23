import type { Entity } from '@/core/ecs/World';
import { Comp, type Collider, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import { damageEnemy, explode } from './combat';

const abilityScratch: Entity[] = [];

/**
 * Late-game abilities unlocked through task rewards. Kept run-scoped and
 * intentionally simple: thorns is a short-range aura, shockwave is a periodic
 * explosion, revive is handled by Simulation at the death check.
 */
export function abilitySystem(ctx: SimContext, dt: number): void {
  const { world, run, spatial } = ctx;
  const transform = world.get<Transform>(run.player, Comp.Transform);
  if (!transform) return;

  if (run.abilities.has('thorns')) {
    const timer = (run.abilityTimers.thorns ?? 0) - dt;
    if (timer <= 0) {
      run.abilityTimers.thorns = 0.8;
      const radius = 115;
      spatial.queryInto(transform.x, transform.y, radius, abilityScratch);
      for (const enemy of abilityScratch) {
        if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;
        const enemyTransform = world.get<Transform>(enemy, Comp.Transform);
        const collider = world.get<Collider>(enemy, Comp.Collider);
        if (!enemyTransform || !collider) continue;
        const dx = enemyTransform.x - transform.x;
        const dy = enemyTransform.y - transform.y;
        const reach = radius + collider.radius;
        if (dx * dx + dy * dy > reach * reach) continue;

        damageEnemy(
          ctx,
          enemy,
          10 * run.stats.damageMul,
          enemyTransform.x,
          enemyTransform.y,
        );
        ctx.effects.hit(enemyTransform.x, enemyTransform.y, '#a9c98a', 2);
      }
    } else {
      run.abilityTimers.thorns = timer;
    }
  }

  if (run.abilities.has('shockwave')) {
    const timer = (run.abilityTimers.shockwave ?? 0) - dt;
    if (timer <= 0) {
      run.abilityTimers.shockwave = 6;
      explode(
        ctx,
        transform.x,
        transform.y,
        155,
        48 * run.stats.damageMul,
        '#9fb7b5',
      );
    } else {
      run.abilityTimers.shockwave = timer;
    }
  }
}
