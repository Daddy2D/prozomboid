import type { BiomeId } from '@/game/city/biomes';

export type DailyMetric = 'kills' | 'xp';

export interface DailyTaskDef {
  id: string;
  biome: BiomeId;
  metric: DailyMetric;
  target: number;
  gold: number;
  medals: number;
}

export const DAILY_TASKS: readonly DailyTaskDef[] = [
  { id: 'd-hunt-industrial', biome: 'industrial', metric: 'kills', target: 300, gold: 80, medals: 1 },
  { id: 'd-xp-industrial', biome: 'industrial', metric: 'xp', target: 1200, gold: 70, medals: 1 },
  { id: 'd-hunt-metro', biome: 'metro', metric: 'kills', target: 250, gold: 80, medals: 1 },
  { id: 'd-xp-metro', biome: 'metro', metric: 'xp', target: 1200, gold: 70, medals: 1 },
  { id: 'd-hunt-cemetery', biome: 'cemetery', metric: 'kills', target: 250, gold: 80, medals: 1 },
  { id: 'd-xp-cemetery', biome: 'cemetery', metric: 'xp', target: 1500, gold: 70, medals: 1 },
  { id: 'd-hunt-quarantine', biome: 'quarantine', metric: 'kills', target: 200, gold: 80, medals: 1 },
  { id: 'd-xp-quarantine', biome: 'quarantine', metric: 'xp', target: 1200, gold: 70, medals: 1 },
  { id: 'd-hunt-center', biome: 'center', metric: 'kills', target: 200, gold: 70, medals: 1 },
  { id: 'd-xp-center', biome: 'center', metric: 'xp', target: 1000, gold: 70, medals: 1 },
  { id: 'd-hunt-harbor', biome: 'harbor', metric: 'kills', target: 220, gold: 80, medals: 1 },
  { id: 'd-xp-harbor', biome: 'harbor', metric: 'xp', target: 1200, gold: 70, medals: 1 },
];

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Three deterministic daily tasks for a UTC date. */
export function dailyForDate(date: string): DailyTaskDef[] {
  const pool = [...DAILY_TASKS];
  const picked: DailyTaskDef[] = [];
  let seed = hashString(date);

  while (picked.length < 3 && pool.length > 0) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const index = seed % pool.length;
    const [task] = pool.splice(index, 1);
    if (task) picked.push(task);
  }

  return picked;
}
