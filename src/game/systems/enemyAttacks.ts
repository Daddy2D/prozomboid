import type { Entity } from '@/core/ecs/World';
import { Comp, type Collider, type EnemyTag, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';

const enemyScratch: Entity[] = [];

/**
 * Ranged regular enemies. Kept separate from contact damage so spitters can
 * fire while keeping their distance.
 */
export function enemyAttackSystem(ctx: SimContext): void {
  const { world, run, factory } = ctx;
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  const playerCollider = world.get<Collider>(run.player, Comp.Collider);
  if (!playerTransform || !playerCollider) return;

  const enemies = world.queryInto(Comp.EnemyTag | Comp.Transform, enemyScratch);

  for (const entity of enemies) {
    const tag = world.get<EnemyTag>(entity, Comp.EnemyTag);
    const transform = world.get<Transform>(entity, Comp.Transform);
    if (!tag || !transform) continue;
    if (tag.behavior !== 'spitter') continue;
    if (run.time < tag.nextAttackAt) continue;

    const dx = playerTransform.x - transform.x;
    const dy = playerTransform.y - transform.y;
    const distance = Math.hypot(dx, dy);
    if (
      distance > tag.attackRange * run.enemyAttackRangeMul ||
      distance < 0.001
    ) {
      continue;
    }

    const angle = Math.atan2(dy, dx);
    const speed = tag.projectileSpeed;
    factory.createProjectile(
      transform.x + Math.cos(angle) * 16,
      transform.y + Math.sin(angle) * 16,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed,
      tag.projectileDamage,
      0,
      2.8,
      '#a9c46a',
      5,
      0,
      0,
      true,
    );

    tag.nextAttackAt = run.time + tag.attackCooldown;
    ctx.events.emit({ type: 'enemyShoot', x: transform.x, y: transform.y });
  }
}
