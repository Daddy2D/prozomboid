export interface DailyData {
  /** UTC date key, YYYY-MM-DD. */
  date: string;
  progress: Record<string, number>;
  /** Task ids whose reward has already been claimed. */
  claimed: string[];
  /** Tasks completed in light mode: their reward is medals-only. */
  lightTasks: string[];
}

export function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function previousUtcDateKey(date = new Date()): string {
  return new Date(date.getTime() - 86_400_000).toISOString().slice(0, 10);
}

export function createDaily(date = utcDateKey()): DailyData {
  return { date, progress: {}, claimed: [], lightTasks: [] };
}

export function normalizeDaily(
  value: unknown,
  date = utcDateKey(),
): DailyData {
  if (!value || typeof value !== 'object') return createDaily(date);
  const source = value as Record<string, unknown>;
  if (source.date !== date) return createDaily(date);

  const progress: Record<string, number> = {};
  if (source.progress && typeof source.progress === 'object') {
    for (const [id, raw] of Object.entries(
      source.progress as Record<string, unknown>,
    )) {
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
      progress[id] = Math.floor(raw);
    }
  }

  const claimed: string[] = [];
  // `rewarded` was the old auto-claim field; keep it as claimed for migration.
  const rawClaimed = Array.isArray(source.claimed)
    ? source.claimed
    : Array.isArray(source.rewarded)
      ? source.rewarded
      : [];
  for (const id of rawClaimed) {
    if (typeof id === 'string' && !claimed.includes(id)) claimed.push(id);
  }

  const lightTasks: string[] = [];
  if (Array.isArray(source.lightTasks)) {
    for (const id of source.lightTasks) {
      if (typeof id === 'string' && !lightTasks.includes(id)) lightTasks.push(id);
    }
  }

  return { date, progress, claimed, lightTasks };
}
