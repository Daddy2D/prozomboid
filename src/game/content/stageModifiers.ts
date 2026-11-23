import type { Random } from '@/core/math/Random';
import type { WeatherKind } from '@/game/RunState';

export type StageModifierId =
  | 'standard'
  | 'rain'
  | 'fog'
  | 'elite'
  | 'horde'
  | 'fast'
  | 'armored'
  | 'frenzy'
  | 'storm'
  | 'toxic'
  | 'blackout'
  | 'champion';

export interface StageModifierDef {
  id: StageModifierId;
  spawnMul: number;
  enemySpeedMul: number;
  enemyDamageMul: number;
  eliteChance: number;
  enemyArmor: number;
  weather?: WeatherKind;
  /** Multiplier for the base day/night and weather visibility. */
  visibility?: number;
}

export const STAGE_MODIFIERS: Record<StageModifierId, StageModifierDef> = {
  standard: {
    id: 'standard',
    spawnMul: 1,
    enemySpeedMul: 1,
    enemyDamageMul: 1,
    eliteChance: 0,
    enemyArmor: 0,
  },
  rain: {
    id: 'rain',
    spawnMul: 1.08,
    enemySpeedMul: 0.97,
    enemyDamageMul: 1,
    eliteChance: 0.01,
    enemyArmor: 0,
    weather: 'rain',
  },
  fog: {
    id: 'fog',
    spawnMul: 1.04,
    enemySpeedMul: 0.96,
    enemyDamageMul: 1.05,
    eliteChance: 0.02,
    enemyArmor: 0,
    weather: 'fog',
  },
  elite: {
    id: 'elite',
    spawnMul: 1,
    enemySpeedMul: 1,
    enemyDamageMul: 1,
    eliteChance: 0.1,
    enemyArmor: 0,
  },
  horde: {
    id: 'horde',
    spawnMul: 1.22,
    enemySpeedMul: 1,
    enemyDamageMul: 1,
    eliteChance: 0.02,
    enemyArmor: 0,
  },
  fast: {
    id: 'fast',
    spawnMul: 1,
    enemySpeedMul: 1.12,
    enemyDamageMul: 1,
    eliteChance: 0.01,
    enemyArmor: 0,
  },
  armored: {
    id: 'armored',
    spawnMul: 1,
    enemySpeedMul: 0.95,
    enemyDamageMul: 1.05,
    eliteChance: 0.02,
    enemyArmor: 1,
  },
  frenzy: {
    id: 'frenzy',
    spawnMul: 1.08,
    enemySpeedMul: 1.05,
    enemyDamageMul: 1.16,
    eliteChance: 0.03,
    enemyArmor: 0,
  },
  storm: {
    id: 'storm',
    spawnMul: 1.12,
    enemySpeedMul: 1.12,
    enemyDamageMul: 1.05,
    eliteChance: 0.04,
    enemyArmor: 0,
    weather: 'rain',
  },
  toxic: {
    id: 'toxic',
    spawnMul: 1.05,
    enemySpeedMul: 1,
    enemyDamageMul: 1.1,
    eliteChance: 0.03,
    enemyArmor: 1,
    weather: 'fog',
  },
  blackout: {
    id: 'blackout',
    spawnMul: 1,
    enemySpeedMul: 1.05,
    enemyDamageMul: 1.08,
    eliteChance: 0.02,
    enemyArmor: 0,
    visibility: 0.55,
  },
  champion: {
    id: 'champion',
    spawnMul: 1.15,
    enemySpeedMul: 1.08,
    enemyDamageMul: 1.12,
    eliteChance: 0.06,
    enemyArmor: 1,
  },
};

const RANDOM_POOL: StageModifierId[] = [
  'elite',
  'horde',
  'fast',
  'armored',
  'frenzy',
];

const FIXED_BY_STAGE: readonly StageModifierId[] = [
  'standard',
  'rain',
  'elite',
  'fog',
  'horde',
  'storm',
  'toxic',
  'blackout',
  'frenzy',
  'champion',
];

function fixedForStage(stage: number): StageModifierId {
  const safe = Math.max(1, Math.floor(stage));
  return FIXED_BY_STAGE[(safe - 1) % FIXED_BY_STAGE.length] ?? 'standard';
}

/** Fixed stage modifier + one random modifier from the pool. */
export function rollStageModifiers(
  stage: number,
  rng: Random,
): StageModifierDef[] {
  const fixed = fixedForStage(stage);
  const pool = RANDOM_POOL.filter((id) => id !== fixed);
  const randomId = pool[rng.int(0, pool.length)] ?? 'fast';
  return [STAGE_MODIFIERS[fixed], STAGE_MODIFIERS[randomId]];
}
