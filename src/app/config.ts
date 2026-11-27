/** Support channel shown in settings; required by VK moderation. Replace before submitting. */
export const SUPPORT_EMAIL = 'support@example.com';

export const TICK_RATE = 60;
export const FIXED_DT = 1 / TICK_RATE;
/** Never simulate more than 250ms of backlog in one frame. */
export const MAX_FRAME_DT = 0.25;

export const PLAYER = {
  radius: 14,
  speed: 232,
  maxHp: 100,
  pickupRadius: 104,
  contactInvuln: 0.45,
} as const;

export const ENEMY_CAP = 450;

/** Finite circular world with a soft contaminated perimeter. */
export const WORLD = {
  radius: 6200,
  edgeWidth: 600,
  edgeSlow: 0.65,
  edgeDamage: 3,
  edgeDamageInterval: 0.5,
} as const;

/** Maximum weapon slots in a single run. Extra weapons stay in the codex only. */
export const WEAPON_SLOTS = 8;

export const SPAWN = {
  baseInterval: 1.15,
  minInterval: 0.14,
  rampSeconds: 170,
  ringPadding: 140,
  batchEvery: 42,
  maxBatch: 4,
} as const;

export const PICKUP = {
  magnetSpeed: 640,
  healthChance: 0.022,
  healthAmount: 0.25,
  /** Ground gems are merged into cell piles above this count. */
  maxGround: 90,
  /** XP gems inside one cell collapse into a single larger gem. */
  mergeCell: 128,
} as const;

export const RARE_DROP = {
  /** First cache appears at five minutes. */
  firstAt: 300,
  minInterval: 300,
  maxInterval: 600,
  minXpOnGround: 20,
  retryDelay: 30,
  spawnMin: 700,
  spawnMax: 1100,
  guardOffset: 64,
  guardHpBase: 2.2,
  guardHpPerLevel: 0.08,
  guardDamageMul: 1.25,
  cacheRadius: 14,
  vacuumDuration: 2.4,
  vacuumSpeed: 2600,
} as const;

export const GRID_SIZE = 96;

/**
 * City layout constants. Everything is tile aligned so the placeholder shapes
 * can later be replaced by tileset pieces without changing collision data.
 */
export const CITY = {
  tile: 32,
  cell: 640,
  road: 128,
  /** Keep this many world units generated around the player. */
  ensureRadius: 1800,
} as const;

export const COLORS = {
  background: '#0b0e0d',
  asphalt: '#0c0e0c',
  grid: 'rgba(230, 221, 196, 0.08)',
  player: '#e6ddc4',
  playerCore: '#fff4d6',
  xp: '#d8a544',
  health: '#b3261e',
  danger: '#f26a2e',
  text: '#e6ddc4',
} as const;
