import type { Entity, World } from '@/core/ecs/World';

/**
 * Entity pool backed by `World.park` / `World.unpark`.
 *
 * Parked entities disappear from every query but keep their component objects
 * and masks. Reusing them avoids the per-spawn Map/array churn that becomes
 * noticeable once the horde approaches ENEMY_CAP.
 */
export class EntityPool {
  private readonly free: Entity[] = [];

  constructor(private readonly world: World) {}

  acquire(): Entity {
    while (this.free.length > 0) {
      const entity = this.free.pop();
      if (entity !== undefined && this.world.unpark(entity)) return entity;
    }
    return this.world.create();
  }

  release(entity: Entity): void {
    if (this.world.park(entity)) this.free.push(entity);
  }

  get parkedCount(): number {
    return this.free.length;
  }
}

/**
 * One pool per pooled archetype. Keeping enemies, projectiles and pickups in
 * separate pools guarantees a projectile never inherits an enemy's component
 * mask on reuse.
 */
export class EntityPools {
  readonly enemies: EntityPool;
  readonly projectiles: EntityPool;
  readonly pickups: EntityPool;

  constructor(world: World) {
    this.enemies = new EntityPool(world);
    this.projectiles = new EntityPool(world);
    this.pickups = new EntityPool(world);
  }

  releaseEnemy(entity: Entity): void {
    this.enemies.release(entity);
  }

  releaseProjectile(entity: Entity): void {
    this.projectiles.release(entity);
  }

  releasePickup(entity: Entity): void {
    this.pickups.release(entity);
  }
}
