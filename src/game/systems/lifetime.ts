import type { Entity } from '@/core/ecs/World';
import { Comp, type Projectile, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import { explode } from './combat';

const projectileScratch: Entity[] = [];

/** Removes expired projectiles and detonates explosive rounds. */
export function lifetimeSystem(ctx: SimContext, dt: number): void {
  const { world } = ctx;
  const projectiles = world.queryInto(Comp.Projectile, projectileScratch);

  for (const entity of projectiles) {
    const projectile = world.get<Projectile>(entity, Comp.Projectile);
    if (!projectile) continue;
    projectile.ttl -= dt;
    if (projectile.ttl > 0) continue;

    if (projectile.explosionRadius > 0) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      if (transform) {
        explode(
          ctx,
          transform.x,
          transform.y,
          projectile.explosionRadius,
          projectile.explosionDamage,
          projectile.color,
          projectile.source,
          projectile.hostile,
        );
      }
    }
    ctx.pools.releaseProjectile(entity);
  }
}
