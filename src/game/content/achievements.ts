import type { SaveData } from '@/core/save/SaveStore';
import { BOSSES, CHAMPION } from './bosses';
import { ENEMIES } from './enemies';
import { EVOLUTIONS } from './evolutions';
import { WEAPONS } from './weapons';

export type AchievementTierId =
  | 'copper'
  | 'silver'
  | 'gold'
  | 'diamond'
  | 'divine';

export type AchievementCategory =
  | 'zombies'
  | 'bosses'
  | 'weapons'
  | 'biomes'
  | 'weather'
  | 'hardcore'
  | 'light'
  | 'daily'
  | 'victories'
  | 'tasks'
  | 'medals'
  | 'coins'
  | 'rare';

export interface AchievementTierDef {
  id: AchievementTierId;
  color: string;
}

export const ACHIEVEMENT_TIERS: readonly AchievementTierDef[] = [
  { id: 'copper', color: '#c77b3a' },
  { id: 'silver', color: '#cfd6dd' },
  { id: 'gold', color: '#ffd45e' },
  { id: 'diamond', color: '#5fe3d0' },
  { id: 'divine', color: '#ff4d4d' },
];

const ZOMBIE_THRESHOLDS = [50, 250, 1000, 5000, 25000];
const BOSS_THRESHOLDS = [1, 5, 15, 50, 150];
const VICTORY_THRESHOLDS = [1, 5, 15, 40, 100];
const TASK_THRESHOLDS = [1, 10, 30, 80, 200];
const MEDAL_THRESHOLDS = [10, 50, 200, 600, 2000];
const COIN_THRESHOLDS = [2500, 25000, 100000, 500000, 2500000];
const BIOME_VISIT_THRESHOLDS = [1, 2, 3, 4, 5];
const BIOME_TIME_THRESHOLDS = [300, 900, 1800, 3600, 7200];
const WEAPON_DAMAGE_THRESHOLDS = [10000, 75000, 300000, 1000000, 5000000];
const NIGHT_BOSS_THRESHOLDS = [1, 5, 15, 40, 100];
const FOG_KILL_THRESHOLDS = [500, 2500, 10000, 25000, 75000];
const HARDCORE_WIN_THRESHOLDS = [1, 5, 15, 40, 100];
const HARDCORE_STAGE_THRESHOLDS = [1, 3, 5, 10, 20];
const DAILY_STREAK_THRESHOLDS = [3, 7, 14, 30, 100];

export interface AchievementDef {
  id: string;
  category: AchievementCategory;
  name: string;
  /** Localized content id, e.g. enemy:walker or boss:butcher. */
  contentId?: string;
  /** Localized i18n key for achievements without contentId. */
  nameKey?: string;
  thresholds: readonly number[];
  value(save: SaveData): number;
}

const zombieAchievements: AchievementDef[] = ENEMIES.filter(
  (enemy) => !enemy.miniBoss,
).map((enemy) => ({
  id: `zombie:${enemy.id}`,
  category: 'zombies',
  name: enemy.name,
  contentId: `enemy:${enemy.id}`,
  thresholds: ZOMBIE_THRESHOLDS,
  value: (save) => save.codex.enemies[enemy.id] ?? 0,
}));

const miniBossAchievements: AchievementDef[] = ENEMIES.filter(
  (enemy) => enemy.miniBoss,
).map((enemy) => ({
  id: `miniboss:${enemy.id}`,
  category: 'biomes',
  name: enemy.name,
  contentId: `enemy:${enemy.id}`,
  thresholds: BOSS_THRESHOLDS,
  value: (save) => save.codex.enemies[enemy.id] ?? 0,
}));

const bossAchievements: AchievementDef[] = [...BOSSES, CHAMPION].map(
  (boss) => ({
    id: `boss:${boss.id}`,
    category: 'bosses',
    name: boss.name,
    contentId: `boss:${boss.id}`,
    thresholds: BOSS_THRESHOLDS,
    value: (save) =>
      save.codex.enemies[boss.id] ??
      (save.codex.bossesDefeated.includes(boss.id) ? 1 : 0),
  }),
);

const biomeAchievements: AchievementDef[] = [
  {
    id: 'biome:visits',
    category: 'biomes',
    name: 'Все биомы',
    nameKey: 'achievement.allBiomes',
    thresholds: BIOME_VISIT_THRESHOLDS,
    value: (save) => save.codex.biomes.length,
  },
  ...[
    'center',
    'industrial',
    'metro',
    'cemetery',
    'quarantine',
    'harbor',
  ].map((biome) => ({
    id: `biome-time:${biome}`,
    category: 'biomes' as const,
    name: biome,
    nameKey: `biome.${biome}`,
    thresholds: BIOME_TIME_THRESHOLDS,
    value: (save: SaveData) => save.biomeTime[biome] ?? 0,
  })),
];

function weaponLevelThresholds(maxLevel: number): number[] {
  if (maxLevel <= 5) return [1, 2, 3, 4, maxLevel];
  if (maxLevel === 6) return [1, 2, 4, 5, 6];
  return [1, 3, 5, 7, maxLevel];
}

const weaponAchievements: AchievementDef[] = WEAPONS.flatMap((weapon) => [
  {
    id: `weapon-level:${weapon.id}`,
    category: 'weapons' as const,
    name: weapon.name,
    contentId: `weapon:${weapon.id}`,
    thresholds: weaponLevelThresholds(weapon.maxLevel),
    value: (save: SaveData) => save.codex.weapons[weapon.id] ?? 0,
  },
  {
    id: `weapon-damage:${weapon.id}`,
    category: 'weapons' as const,
    name: weapon.name,
    contentId: `weapon:${weapon.id}`,
    thresholds: WEAPON_DAMAGE_THRESHOLDS,
    value: (save: SaveData) => save.weaponDamage[weapon.id] ?? 0,
  },
]);

const weatherAchievements: AchievementDef[] = [
  {
    id: 'weather:night-boss',
    category: 'weather',
    name: 'Ночная охота',
    nameKey: 'achievement.nightBoss',
    thresholds: NIGHT_BOSS_THRESHOLDS,
    value: (save) => save.nightBossKills,
  },
  {
    id: 'weather:fog-kills',
    category: 'weather',
    name: 'Туманная жатва',
    nameKey: 'achievement.fogKills',
    thresholds: FOG_KILL_THRESHOLDS,
    value: (save) => save.fogKills,
  },
];

const hardcoreAchievements: AchievementDef[] = [
  {
    id: 'hardcore:wins',
    category: 'hardcore',
    name: 'Хардкор',
    nameKey: 'achievement.hardcoreWins',
    thresholds: HARDCORE_WIN_THRESHOLDS,
    value: (save) => save.hardcoreWins,
  },
  {
    id: 'hardcore:stage',
    category: 'hardcore',
    name: 'Этапы подряд',
    nameKey: 'achievement.hardcoreStage',
    thresholds: HARDCORE_STAGE_THRESHOLDS,
    value: (save) => save.hardcoreStage,
  },
  {
    id: 'hardcore:champion',
    category: 'hardcore',
    name: 'Чемпион на хардкоре',
    nameKey: 'achievement.hardcoreChampion',
    thresholds: HARDCORE_STAGE_THRESHOLDS,
    value: (save) => save.hardcoreChampionKills,
  },
];

const lightAchievements: AchievementDef[] = [
  {
    id: 'light:wins',
    category: 'light',
    name: 'Лёгкий режим',
    nameKey: 'achievement.lightWins',
    thresholds: HARDCORE_WIN_THRESHOLDS,
    value: (save) => save.lightWins,
  },
  {
    id: 'light:stage',
    category: 'light',
    name: 'Этапы на лёгком',
    nameKey: 'achievement.lightStage',
    thresholds: HARDCORE_STAGE_THRESHOLDS,
    value: (save) => save.lightStage,
  },
  {
    id: 'light:champion',
    category: 'light',
    name: 'Чемпион на лёгком',
    nameKey: 'achievement.lightChampion',
    thresholds: HARDCORE_STAGE_THRESHOLDS,
    value: (save) => save.lightChampionKills,
  },
];

const dailyAchievement: AchievementDef = {
  id: 'daily:streak',
  category: 'daily',
  name: 'Серия дней',
  nameKey: 'achievement.dailyStreak',
  thresholds: DAILY_STREAK_THRESHOLDS,
  value: (save) => save.dailyStreak,
};

const progressAchievements: AchievementDef[] = [
  {
    id: 'progress:victories',
    category: 'victories',
    name: 'Победы',
    thresholds: VICTORY_THRESHOLDS,
    value: (save) => save.runsWon,
  },
  {
    id: 'progress:tasks',
    category: 'tasks',
    name: 'Задания',
    thresholds: TASK_THRESHOLDS,
    value: (save) => save.tasksCompleted,
  },
  {
    id: 'progress:medals',
    category: 'medals',
    name: 'Медали',
    thresholds: MEDAL_THRESHOLDS,
    value: (save) => save.totalMedalsEarned,
  },
  {
    id: 'progress:coins',
    category: 'coins',
    name: 'Монеты',
    thresholds: COIN_THRESHOLDS,
    value: (save) => save.totalGoldEarned,
  },
];

const rareAchievements: AchievementDef[] = [
  {
    id: 'rare:evolutions',
    category: 'rare',
    name: 'Эволюции',
    nameKey: 'achievement.evolutions',
    thresholds: [1, 3, 6, 9, 11],
    value: (save) =>
      EVOLUTIONS.filter(
        (evolution) => (save.codex.weapons[evolution.weapon.id] ?? 0) > 0,
      ).length,
  },
  {
    id: 'rare:cache',
    category: 'rare',
    name: 'Санитарный рейс',
    nameKey: 'achievement.cache',
    thresholds: [1],
    value: (save) =>
      (save.codex.rareDrops ?? []).includes('quarantine_cache') ? 1 : 0,
  },
];

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...zombieAchievements,
  ...bossAchievements,
  ...miniBossAchievements,
  ...biomeAchievements,
  ...weaponAchievements,
  ...weatherAchievements,
  ...hardcoreAchievements,
  ...lightAchievements,
  dailyAchievement,
  ...progressAchievements,
  ...rareAchievements,
];

/** Number of achieved tiers, 0..5. */
export function achievedTiers(
  achievement: AchievementDef,
  save: SaveData,
): number {
  const value = achievement.value(save);
  let count = 0;
  for (const threshold of achievement.thresholds) {
    if (value >= threshold) count += 1;
  }
  return count;
}

export function totalTiersUnlocked(save: SaveData): number {
  return ACHIEVEMENTS.reduce(
    (total, achievement) => total + achievedTiers(achievement, save),
    0,
  );
}

export function totalTiersAvailable(): number {
  return ACHIEVEMENTS.reduce(
    (total, achievement) => total + achievement.thresholds.length,
    0,
  );
}

const RANK_THRESHOLDS = [0, 10, 30, 60, 100, 150, 220];

export function rankIndexForTiers(unlocked: number): number {
  let index = 0;
  for (let i = 0; i < RANK_THRESHOLDS.length; i += 1) {
    if (unlocked >= RANK_THRESHOLDS[i]) index = i;
  }
  return index;
}

export interface AchievementUnlock {
  achievement: AchievementDef;
  tierIndex: number;
  tier: AchievementTierDef;
}

export function newlyUnlockedAchievements(
  before: SaveData,
  after: SaveData,
): AchievementUnlock[] {
  const unlocks: AchievementUnlock[] = [];
  for (const achievement of ACHIEVEMENTS) {
    const oldTiers = achievedTiers(achievement, before);
    const newTiers = achievedTiers(achievement, after);
    for (let index = oldTiers; index < newTiers; index += 1) {
      unlocks.push({
        achievement,
        tierIndex: index,
        tier: ACHIEVEMENT_TIERS[index],
      });
    }
  }
  return unlocks;
}
