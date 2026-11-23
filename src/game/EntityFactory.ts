import { COLORS, PLAYER } from '@/app/config';
import { World, type Entity } from '@/core/ecs/World';
import { Comp } from '@/game/components';
import type { BossDef } from '@/game/content/bosses';
import type { EnemyDef } from '@/game/content/enemies';
import type {
  Beam,
  BossTag,
  Collider,
  DamageType,
  EnemyTag,
  Health,
  Pickup,
  PickupKind,
  Projectile,
  Renderable,
  Transform,
  Velocity,
  Zone,
} from '@/game/components';
import type { EntityPools } from '@/game/pools';

export function pickupRenderRadius(
  kind: PickupKind,
  value: number,
): number {
  if (kind === 'health') return 8;
  if (kind === 'cache') return 14;
  return 5 + Math.min(6, Math.sqrt(Math.max(1, value)) * 1.8);
}

/**
 * Entity construction is centralized here so components stay consistent and
 * spawning systems never forget a required piece (e.g. Transform + Renderable).
 *
 * Pooled archetypes reuse the existing component objects and only reset their
 * fields, which keeps spawning cheap at the 450-enemy cap.
 */
export class EntityFactory {
  constructor(
    private readonly world: World,
    private readonly pools: EntityPools,
  ) {}

  createPlayer(x: number, y: number): Entity {
    const entity = this.world.create();
    this.setTransform(entity, x, y, 0);
    this.setVelocity(entity);
    this.setHealth(entity, PLAYER.maxHp, PLAYER.maxHp);
    this.setCollider(entity, PLAYER.radius);
    this.world.add(entity, Comp.PlayerTag, {
      speed: PLAYER.speed,
      pickupRadius: PLAYER.pickupRadius,
    });
    this.setRenderable(entity, 'player', COLORS.player, PLAYER.radius);
    return entity;
  }

  createEnemy(
    def: EnemyDef,
    x: number,
    y: number,
    hpMultiplier: number,
    damageMultiplier: number,
    speedMultiplier: number,
    elite = false,
    armorBonus = 0,
  ): Entity {
    const entity = this.pools.enemies.acquire();
    const hp = def.hp * hpMultiplier;

    this.setTransform(entity, x, y, 0);
    this.setVelocity(entity);
    this.setHealth(entity, hp, hp);
    this.setCollider(entity, def.radius);

    const tag = this.world.get<EnemyTag>(entity, Comp.EnemyTag) ?? this.world.add(entity, Comp.EnemyTag, {
      defId: def.id,
      speed: 0,
      damage: 0,
      xp: 0,
      nextAttackAt: 0,
      flash: 0,
      behavior: 'chase',
      armor: 0,
      attackRange: 0,
      attackCooldown: 2.5,
      projectileSpeed: 0,
      projectileDamage: 0,
      explodeRadius: 0,
      explodeDamage: 0,
      ability: 'none',
      specialNextAt: -1,
      specialUntil: 0,
      invulnUntil: 0,
      elite,
      slowUntil: 0,
      slowFactor: 1,
      knockbackX: 0,
      knockbackY: 0,
      knockbackUntil: 0,
    });
    tag.defId = def.id;
    tag.speed = def.speed * speedMultiplier;
    tag.damage = def.damage * damageMultiplier;
    tag.xp = def.xp;
    tag.nextAttackAt = 0;
    tag.flash = 0;
    tag.behavior = def.behavior ?? 'chase';
    tag.armor = (def.armor ?? 0) + armorBonus;
    tag.attackRange = def.attackRange ?? 0;
    tag.attackCooldown = def.attackCooldown ?? 2.5;
    tag.projectileSpeed = def.projectileSpeed ?? 240;
    tag.projectileDamage = (def.projectileDamage ?? def.damage) * damageMultiplier;
    tag.explodeRadius = def.explodeRadius ?? 0;
    tag.explodeDamage = (def.explodeDamage ?? 0) * damageMultiplier;
    tag.ability = def.ability ?? 'none';
    tag.specialNextAt = -1;
    tag.specialUntil = 0;
    tag.invulnUntil = 0;
    tag.elite = elite;

    this.setRenderable(entity, 'enemy', def.color, def.radius);
    return entity;
  }

  /** Bosses are created outside the enemy pool so their BossTag never leaks. */
  createBoss(
    def: BossDef,
    x: number,
    y: number,
    hpMultiplier: number,
    damageMultiplier: number,
  ): Entity {
    const entity = this.world.create();
    const hp = def.hp * hpMultiplier;

    this.setTransform(entity, x, y, 0);
    this.setVelocity(entity);
    this.setHealth(entity, hp, hp);
    this.setCollider(entity, def.radius);

    this.world.add(entity, Comp.EnemyTag, {
      defId: def.id,
      speed: def.speed,
      damage: def.damage * damageMultiplier,
      xp: def.xp,
      nextAttackAt: 0,
      flash: 0,
      behavior: 'boss',
      armor: def.armor ?? 0,
      attackRange: 0,
      attackCooldown: 2.5,
      projectileSpeed: 240,
      projectileDamage: def.damage * damageMultiplier,
      explodeRadius: 0,
      explodeDamage: 0,
      ability: 'none',
      specialNextAt: -1,
      specialUntil: 0,
      invulnUntil: 0,
      elite: true,
      slowUntil: 0,
      slowFactor: 1,
      knockbackX: 0,
      knockbackY: 0,
      knockbackUntil: 0,
    });

    this.world.add(entity, Comp.BossTag, {
      defId: def.id,
      noticed: false,
      enraged: false,
      enrageAt: def.enrageAt,
      phase2: false,
      phase3: false,
      phase: 'dormant',
      phaseUntil: 0,
      nextAbilityAt: 0,
      nextSecondaryAt: 0,
      nextPhasePulseAt: 0,
      arenaX: x,
      arenaY: y,
      pendingAbility: 'none',
      dirX: 0,
      dirY: 0,
      targetX: x,
      targetY: y,
      telegraph: 'none',
      telegraphX: x,
      telegraphY: y,
      telegraphRadius: 0,
      telegraphLength: 0,
      telegraphWidth: 0,
      abilityStep: 0,
    } satisfies BossTag);

    this.setRenderable(entity, 'boss', def.color, def.radius);
    return entity;
  }

  createProjectile(
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage: number,
    pierce: number,
    ttl: number,
    color: string,
    radius: number,
    explosionRadius = 0,
    explosionDamage = 0,
    hostile = false,
    damageType: DamageType = 'bullet',
    source?: string,
  ): Entity {
    const entity = this.pools.projectiles.acquire();
    this.setTransform(entity, x, y, Math.atan2(vy, vx));
    this.setVelocity(entity, vx, vy);
    this.setCollider(entity, radius);

    const projectile = this.world.get<Projectile>(entity, Comp.Projectile) ?? this.world.add(entity, Comp.Projectile, {
      damage: 0,
      pierce: 0,
      ttl: 0,
      hit: new Set<Entity>(),
      color: '',
      explosionRadius: 0,
      explosionDamage: 0,
      hostile: false,
      damageType: 'bullet',
      source: undefined,
    });
    projectile.damage = damage;
    projectile.pierce = pierce;
    projectile.ttl = ttl;
    projectile.hit.clear();
    projectile.color = color;
    projectile.explosionRadius = explosionRadius;
    projectile.explosionDamage = explosionDamage;
    projectile.hostile = hostile;
    projectile.damageType = damageType;
    projectile.source = source;

    this.setRenderable(entity, 'projectile', color, radius);
    return entity;
  }

  createPickup(x: number, y: number, kind: PickupKind, value: number): Entity {
    const entity = this.pools.pickups.acquire();
    const radius = pickupRenderRadius(kind, value);

    this.setTransform(entity, x, y, 0);
    this.setVelocity(entity);
    this.setCollider(entity, 0);

    const pickup = this.world.get<Pickup>(entity, Comp.Pickup) ?? this.world.add(entity, Comp.Pickup, {
      kind,
      value,
      locked: kind === 'cache',
    });
    pickup.kind = kind;
    pickup.value = value;
    pickup.locked = kind === 'cache';

    this.setRenderable(
      entity,
      'pickup',
      kind === 'health' ? COLORS.health : COLORS.xp,
      radius,
    );
    return entity;
  }

  /** Non-pooled static area effect (boss hazards). */
  createZone(
    x: number,
    y: number,
    radius: number,
    ttl: number,
    slowFactor: number,
    color: string,
    options?: {
      enemySlowFactor?: number;
      damagePerSecond?: number;
      healPerSecond?: number;
    },
  ): Entity {
    const entity = this.world.create();
    this.setTransform(entity, x, y, 0);
    this.world.add<Zone>(entity, Comp.Zone, {
      radius,
      ttl,
      maxTtl: ttl,
      slowFactor,
      color,
      ...options,
    });
    return entity;
  }

  /** Persistent laser beam between two fixed points. */
  createBeam(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    ttl: number,
    dps: number,
    color: string,
    source?: string,
  ): Entity {
    const entity = this.world.create();
    this.world.add<Beam>(entity, Comp.Beam, {
      x1,
      y1,
      x2,
      y2,
      width,
      ttl,
      maxTtl: ttl,
      dps,
      damageType: 'laser',
      color,
      source,
    });
    return entity;
  }

  private setTransform(entity: Entity, x: number, y: number, rot: number): Transform {
    const transform = this.world.get<Transform>(entity, Comp.Transform) ?? this.world.add(entity, Comp.Transform, {
      x,
      y,
      px: x,
      py: y,
      rot,
    });
    transform.x = x;
    transform.y = y;
    transform.px = x;
    transform.py = y;
    transform.rot = rot;
    return transform;
  }

  private setVelocity(entity: Entity, x = 0, y = 0): Velocity {
    const velocity = this.world.get<Velocity>(entity, Comp.Velocity) ?? this.world.add(entity, Comp.Velocity, {
      x,
      y,
    });
    velocity.x = x;
    velocity.y = y;
    return velocity;
  }

  private setHealth(entity: Entity, hp: number, maxHp: number): Health {
    const health = this.world.get<Health>(entity, Comp.Health) ?? this.world.add(entity, Comp.Health, {
      hp,
      maxHp,
    });
    health.hp = hp;
    health.maxHp = maxHp;
    return health;
  }

  private setCollider(entity: Entity, radius: number): Collider {
    const collider = this.world.get<Collider>(entity, Comp.Collider) ?? this.world.add(entity, Comp.Collider, {
      radius,
    });
    collider.radius = radius;
    return collider;
  }

  private setRenderable(
    entity: Entity,
    kind: Renderable['kind'],
    color: string,
    radius: number,
  ): Renderable {
    const renderable = this.world.get<Renderable>(entity, Comp.Renderable) ?? this.world.add(entity, Comp.Renderable, {
      kind,
      color,
      radius,
    });
    renderable.kind = kind;
    renderable.color = color;
    renderable.radius = radius;
    return renderable;
  }
}
