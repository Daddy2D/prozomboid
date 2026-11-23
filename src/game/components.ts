import type { Entity } from '@/core/ecs/World';

/**
 * Component bits. Keep under 32 bits for the bitmask queries.
 * Add new components at the end to keep masks readable in tooling.
 */
export const Comp = {
  Transform: 1 << 0,
  Velocity: 1 << 1,
  Health: 1 << 2,
  Collider: 1 << 3,
  PlayerTag: 1 << 4,
  EnemyTag: 1 << 5,
  Projectile: 1 << 6,
  Pickup: 1 << 7,
  Renderable: 1 << 8,
  BossTag: 1 << 9,
  Zone: 1 << 10,
  Beam: 1 << 11,
} as const;

export type DamageType = 'bullet' | 'fire' | 'laser' | 'explosive' | 'ability';
export type EnemyAbility =
  | 'none'
  | 'phase'
  | 'burst'
  | 'slime'
  | 'bulletImmune'
  | 'summon'
  | 'burrow';

export interface Transform {
  x: number;
  y: number;
  /** Previous tick position, used for render interpolation. */
  px: number;
  py: number;
  rot: number;
}

export interface Velocity {
  x: number;
  y: number;
}

export interface Health {
  hp: number;
  maxHp: number;
}

export interface Collider {
  radius: number;
}

export interface PlayerTag {
  speed: number;
  pickupRadius: number;
}

export type EnemyBehavior = 'chase' | 'spitter' | 'bomber' | 'boss';

export interface EnemyTag {
  defId: string;
  speed: number;
  damage: number;
  xp: number;
  nextAttackAt: number;
  /** Hit flash timer in seconds. */
  flash: number;
  behavior: EnemyBehavior;
  armor: number;
  attackRange: number;
  attackCooldown: number;
  projectileSpeed: number;
  projectileDamage: number;
  explodeRadius: number;
  explodeDamage: number;
  ability: EnemyAbility;
  /** Ability timers in run-time seconds. */
  specialNextAt: number;
  specialUntil: number;
  /** Damage immunity window (crawler phase). */
  invulnUntil: number;
  /** Elite / mini-boss variant with bonus stats and a gold marker. */
  elite: boolean;
  /** Temporary slow/root from class abilities. */
  slowUntil: number;
  slowFactor: number;
  /** Knockback impulse from psionic wave. */
  knockbackX: number;
  knockbackY: number;
  knockbackUntil: number;
}

export interface Projectile {
  damage: number;
  /** Remaining enemies this projectile can pass through. */
  pierce: number;
  ttl: number;
  hit: Set<Entity>;
  color: string;
  /** > 0 turns the projectile into an area-of-effect shot. */
  explosionRadius: number;
  explosionDamage: number;
  /** Hostile shots damage the player instead of enemies. */
  hostile: boolean;
  damageType: DamageType;
  /** Weapon id that created the projectile, used by statistics. */
  source?: string;
}

/** Persistent laser beam segment. */
export interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  ttl: number;
  maxTtl: number;
  dps: number;
  damageType: DamageType;
  color: string;
  source?: string;
}

export type PickupKind = 'xp' | 'health' | 'cache';

export interface Pickup {
  kind: PickupKind;
  value: number;
  /** Rare caches stay locked until their guard is killed. */
  locked?: boolean;
}

/** Static area effect, e.g. the Druid's slowing plants. */
export interface Zone {
  radius: number;
  ttl: number;
  maxTtl: number;
  slowFactor: number;
  color: string;
  /** Optional class-zone effects. */
  enemySlowFactor?: number;
  damagePerSecond?: number;
  healPerSecond?: number;
}

export type RenderKind = 'player' | 'enemy' | 'projectile' | 'pickup' | 'boss';

export interface Renderable {
  kind: RenderKind;
  color: string;
  radius: number;
}

export type BossPhase =
  | 'dormant'
  | 'chase'
  | 'windup'
  | 'charge'
  | 'recover';

export type BossTelegraphKind = 'none' | 'line' | 'circle';

export type BossAbility =
  | 'none'
  | 'charge'
  | 'stomp'
  | 'mark'
  | 'volley'
  | 'summon'
  | 'blink'
  | 'admiralWave'
  | 'admiralMortar';

/**
 * Boss AI state. Kept in the ECS so rendering and HUD can read telegraphs and
 * phases without duplicating state in the simulation director.
 */
export interface BossTag {
  defId: string;
  noticed: boolean;
  enraged: boolean;
  enrageAt: number;
  /** Set once when the boss reaches 50% HP. */
  phase2: boolean;
  /** Champion only: set once when it reaches 25% HP. */
  phase3: boolean;
  phase: BossPhase;
  phaseUntil: number;
  nextAbilityAt: number;
  nextSecondaryAt: number;
  /** Next radial phase-pulse attack after enrage. */
  nextPhasePulseAt: number;
  /** Visual arena centre captured when the boss notices the player. */
  arenaX: number;
  arenaY: number;
  pendingAbility: BossAbility;
  dirX: number;
  dirY: number;
  targetX: number;
  targetY: number;
  telegraph: BossTelegraphKind;
  telegraphX: number;
  telegraphY: number;
  telegraphRadius: number;
  telegraphLength: number;
  telegraphWidth: number;
  /** Champion ability cycle index. */
  abilityStep: number;
}
