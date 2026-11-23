export interface WeeklyData {
  /** ISO week key, e.g. 2026-W47. */
  week: string;
  /** Contract selected for the next run. */
  active: boolean;
  /** Reward already collected for this week. */
  claimed: boolean;
}

export function isoWeekKey(date = new Date()): string {
  const current = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const day = current.getUTCDay() || 7;
  current.setUTCDate(current.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(current.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((current.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${current.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function createWeekly(date = new Date()): WeeklyData {
  return { week: isoWeekKey(date), active: false, claimed: false };
}

export function normalizeWeekly(
  value: unknown,
  date = new Date(),
): WeeklyData {
  const week = isoWeekKey(date);
  if (!value || typeof value !== 'object') return createWeekly(date);
  const source = value as Record<string, unknown>;
  if (source.week !== week) return createWeekly(date);
  return {
    week,
    active: source.active === true && source.claimed !== true,
    claimed: source.claimed === true,
  };
}
