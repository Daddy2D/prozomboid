import { ENEMY_CAP } from '@/app/config';
import type { GameMode } from '@/core/save/GameMode';

export interface ModeTuning {
  /** Scales enemy and boss stats. */
  enemyHpMul: number;
  enemyDamageMul: number;
  enemySpeedMul: number;
  bossHpMul: number;
  bossDamageMul: number;
  /** Concurrent enemy limit. */
  enemyCap: number;
  /** Small player-side adjustments; light is close to normal. */
  playerDamageMul: number;
  playerXpMul: number;
}

export const MODE_TUNING: Record<GameMode, ModeTuning> = {
  normal: {
    enemyHpMul: 1,
    enemyDamageMul: 1,
    enemySpeedMul: 1,
    bossHpMul: 1,
    bossDamageMul: 1,
    enemyCap: ENEMY_CAP,
    playerDamageMul: 1,
    playerXpMul: 1,
  },
  hardcore: {
    enemyHpMul: 1.5,
    enemyDamageMul: 1.25,
    enemySpeedMul: 1.05,
    bossHpMul: 1.4,
    bossDamageMul: 1.3,
    enemyCap: ENEMY_CAP,
    playerDamageMul: 1,
    playerXpMul: 1,
  },
  light: {
    enemyHpMul: 0.7,
    enemyDamageMul: 0.7,
    enemySpeedMul: 0.9,
    bossHpMul: 0.7,
    bossDamageMul: 0.7,
    enemyCap: 300,
    playerDamageMul: 0.95,
    playerXpMul: 0.9,
  },
};
