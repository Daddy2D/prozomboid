import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type EnemyTag,
  type Transform,
  type Velocity,
} from '@/game/components';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import type { SimContext } from '@/game/context';

const enemyScratch: Entity[] = [];

/**
 * Periodic regular-enemy abilities:
 * - crawler hardens: invulnerable and much slower;
 * - runner bursts into a short speed surge;
 * - brute leaves slowing slime pools behind;
 * - tank's bullet immunity is checked in damageEnemy.
 */
export function enemyAbilitySystem(ctx: SimContext): void {
  const { world, run } = ctx;
  const enemies = world.queryInto(
    Comp.EnemyTag | Comp.Transform | Comp.Velocity,
    enemyScratch,
  );

  for (const entity of enemies) {
    const tag = world.get<EnemyTag>(entity, Comp.EnemyTag);
    const transform = world.get<Transform>(entity, Comp.Transform);
    const velocity = world.get<Velocity>(entity, Comp.Velocity);
    if (!tag || !transform || tag.ability === 'none') continue;

    if (tag.specialNextAt < 0) {
      tag.specialNextAt = run.time + 1.5 + (entity % 7) * 0.25;
    }
    if (run.time < tag.specialNextAt) continue;

    switch (tag.ability) {
      case 'phase':
        tag.specialUntil = run.time + 1.2;
        tag.specialNextAt = run.time + 4.5;
        tag.invulnUntil = tag.specialUntil;
        break;
      case 'burst':
        tag.specialUntil = run.time + 1.5;
        tag.specialNextAt = run.time + 5;
        break;
      case 'slime':
        if (velocity && (velocity.x !== 0 || velocity.y !== 0)) {
          ctx.factory.createZone(
            transform.x,
            transform.y,
            72,
            4,
            0.55,
            '#8a7f45',
          );
          tag.specialNextAt = run.time + 1.6;
        } else {
          tag.specialNextAt = run.time + 0.5;
        }
        break;
      case 'bulletImmune':
        break;
      case 'summon': {
        const walker = ENEMY_BY_ID.get('walker');
        if (walker) {
          for (let i = 0; i < 2; i += 1) {
            const angle = ctx.rng.angle();
            const distance = 34 + ctx.rng.range(0, 24);
            const x = transform.x + Math.cos(angle) * distance;
            const y = transform.y + Math.sin(angle) * distance;
            if (ctx.city.overlaps(x, y, walker.radius + 4)) continue;
            ctx.factory.createEnemy(walker, x, y, 1, 1, 1);
          }
        }
        tag.specialNextAt = run.time + 7;
        ctx.effects.shockwave(
          transform.x,
          transform.y,
          70,
          '#b9a3a0',
          0.4,
          3,
        );
        break;
      }
      case 'burrow': {
        const playerTransform = world.get<Transform>(
          run.player,
          Comp.Transform,
        );
        if (playerTransform) {
          const dx = playerTransform.x - transform.x;
          const dy = playerTransform.y - transform.y;
          const distance = Math.hypot(dx, dy) || 1;
          const step = 130 + (entity % 60);
          const x = transform.x + (dx / distance) * step;
          const y = transform.y + (dy / distance) * step;
          if (!ctx.city.overlaps(x, y, 12)) {
            ctx.effects.death(transform.x, transform.y, '#9a7a56', 10);
            transform.x = x;
            transform.y = y;
            transform.px = x;
            transform.py = y;
            ctx.effects.hit(x, y, '#9a7a56', 6);
          }
        }
        tag.invulnUntil = run.time + 0.8;
        tag.specialUntil = run.time + 0.8;
        tag.specialNextAt = run.time + 5;
        break;
      }
    }
  }
}
