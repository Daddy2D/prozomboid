import type { BiomeId } from '@/game/city/biomes';

export type TaskMetric = 'kills' | 'xp' | 'time' | 'bosses' | 'typeKills';

export interface TaskDef {
  id: string;
  name: string;
  description: string;
  metric: TaskMetric;
  target: number;
  /** Progress only counts while the player is in one of these biomes. */
  biomes: BiomeId[];
  /** Required only for typeKills. */
  enemyType?: string;
  /** 1 = easy, 2 = medium, 3 = hard. Scales the reward power. */
  tier: 1 | 2 | 3;
}

export const TASKS: readonly TaskDef[] = [
  {
    id: 'purge',
    name: 'Зачистка улиц',
    description: 'Уничтожить 2000 зомби.',
    metric: 'kills',
    target: 2000,
    biomes: ['industrial'],
    tier: 2,
  },
  {
    id: 'swarm',
    name: 'Большая чистка',
    description: 'Уничтожить 5000 зомби.',
    metric: 'kills',
    target: 5000,
    biomes: ['industrial', 'metro'],
    tier: 3,
  },
  {
    id: 'survivor',
    name: 'Держать позицию',
    description: 'Продержаться 180 секунд.',
    metric: 'time',
    target: 180,
    biomes: ['center'],
    tier: 1,
  },
  {
    id: 'xp',
    name: 'Сбор трофеев',
    description: 'Собрать 6000 опыта.',
    metric: 'xp',
    target: 6000,
    biomes: ['cemetery'],
    tier: 2,
  },
  {
    id: 'xp-hard',
    name: 'Охотник за опытом',
    description: 'Собрать 18000 опыта.',
    metric: 'xp',
    target: 18000,
    biomes: ['cemetery', 'quarantine'],
    tier: 3,
  },
  {
    id: 'spitters',
    name: 'Охота на плевунов',
    description: 'Уничтожить 500 плевунов.',
    metric: 'typeKills',
    target: 500,
    biomes: ['metro'],
    enemyType: 'spitter',
    tier: 3,
  },
  {
    id: 'bombers',
    name: 'Сапёрная работа',
    description: 'Уничтожить 300 бомберов.',
    metric: 'typeKills',
    target: 300,
    biomes: ['quarantine'],
    enemyType: 'bomber',
    tier: 3,
  },
  {
    id: 'tanks',
    name: 'Вскрытие брони',
    description: 'Уничтожить 120 щитоносцев.',
    metric: 'typeKills',
    target: 120,
    biomes: ['center', 'metro', 'quarantine'],
    enemyType: 'tank',
    tier: 3,
  },
  {
    id: 'boss',
    name: 'Охота на босса',
    description: 'Убить босса.',
    metric: 'bosses',
    target: 1,
    biomes: ['center'],
    tier: 3,
  },
];

export const TASK_BY_ID = new Map(TASKS.map((task) => [task.id, task]));

export const TASK_COST_MEDALS = 5;
