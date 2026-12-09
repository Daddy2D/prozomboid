import {
  createCodex,
  mergeCodex,
  normalizeCodex,
  type CodexData,
} from '@/core/save/Codex';
import {
  CLASS_IDS,
  normalizeClassId,
  type ClassId,
} from '@/core/save/ClassId';
import {
  createDaily,
  normalizeDaily,
  type DailyData,
} from '@/core/save/Daily';
import type { GameMode } from '@/core/save/GameMode';
import {
  createWeekly,
  normalizeWeekly,
  type WeeklyData,
} from '@/core/save/Weekly';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type GameSettings,
} from '@/core/settings';
import type { StorageLike } from '@/core/storage/StorageLike';

export interface SaveData {
  version: 2;
  gold: number;
  bestTime: number;
  bestKills: number;
  /** Purchased permanent upgrade levels, keyed by meta upgrade id. */
  meta: Record<string, number>;
  muted: boolean;
  /** Next campaign stage to play. */
  stage: number;
  /** Hardcore is unlocked after the first victory. */
  hardcoreUnlocked: boolean;
  /** Audio, effects and interface language. */
  settings: GameSettings;
  /** Persistent discovery journal. */
  codex: CodexData;
  /** Medals banked for the next run (daily rewards). */
  medals: number;
  /** Daily challenge progress, reset at 00:00 UTC. */
  daily: DailyData;
  /** Weekly contract selection and reward state. */
  weekly?: WeeklyData;
  /** Lifetime counters used by achievements. */
  totalGoldEarned: number;
  totalMedalsEarned: number;
  tasksCompleted: number;
  runsWon: number;
  biomeTime: Record<string, number>;
  weaponDamage: Record<string, number>;
  nightBossKills: number;
  fogKills: number;
  hardcoreWins: number;
  hardcoreStage: number;
  hardcoreChampionKills: number;
  lightWins: number;
  lightStage: number;
  lightChampionKills: number;
  dailyStreak: number;
  lastDailyClaimDate: string;
  /** Selected rank title index, 0..6. -1 = automatic highest unlocked. */
  titleIndex: number;
  /** Boss-kill currency for starting a run with a character class. */
  chevrons: number;
  /** Class selected in the menu; costs chevrons when the run starts. */
  classId: ClassId;
  /** Timestamp of the last write; the freshest copy wins on boot. */
  savedAt: number;
  /** First-run tutorial finished or skipped. */
  tutorialDone: boolean;
  /** ISO date (YYYY-MM-DD) of the last rewarded chevron. */
  lastAdChevronDate: string;
}

const STORAGE_KEY = 'prozomboid.save.v2';
const LEGACY_KEY = 'prozomboid.save.v1';

const DEFAULT_SAVE: SaveData = {
  version: 2,
  gold: 0,
  bestTime: 0,
  bestKills: 0,
  meta: {},
  muted: false,
  stage: 1,
  hardcoreUnlocked: false,
  settings: { ...DEFAULT_SETTINGS },
  codex: createCodex(),
  medals: 0,
  daily: createDaily(),
  weekly: createWeekly(),
  totalGoldEarned: 0,
  totalMedalsEarned: 0,
  tasksCompleted: 0,
  runsWon: 0,
  biomeTime: {},
  weaponDamage: {},
  nightBossKills: 0,
  fogKills: 0,
  hardcoreWins: 0,
  hardcoreStage: 0,
  hardcoreChampionKills: 0,
  lightWins: 0,
  lightStage: 0,
  lightChampionKills: 0,
  dailyStreak: 0,
  lastDailyClaimDate: '',
  titleIndex: -1,
  chevrons: 0,
  classId: 'none',
  savedAt: 0,
  tutorialDone: false,
  lastAdChevronDate: '',
};

function nonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

function readCounts(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    result[key] = Math.floor(raw);
  }
  return result;
}

function readMeta(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, level] of Object.entries(value as Record<string, unknown>)) {
    if (typeof level !== 'number' || !Number.isFinite(level) || level <= 0) continue;
    result[key] = Math.min(99, Math.floor(level));
  }
  return result;
}

/**
 * Meta progression persistence. Versioned so future schema changes can be
 * migrated instead of wiping player progress. v1 saves are imported on read.
 */
export class SaveStore {
  constructor(
    private readonly storage: StorageLike = window.localStorage,
  ) {}

  /** True when a v2 or legacy v1 save exists in storage. */
  hasSave(): boolean {
    return this.read(STORAGE_KEY) !== null || this.read(LEGACY_KEY) !== null;
  }

  load(): SaveData {
    const current = this.read(STORAGE_KEY);
    if (current) return this.normalize(current);

    // v1 lacked meta/mute; import it instead of wiping existing progress.
    const legacy = this.read(LEGACY_KEY);
    if (legacy) return this.normalize(legacy);

    return {
      ...DEFAULT_SAVE,
      meta: {},
      settings: { ...DEFAULT_SETTINGS },
      codex: createCodex(),
      medals: 0,
      daily: createDaily(),
      weekly: createWeekly(),
      totalGoldEarned: 0,
      totalMedalsEarned: 0,
      tasksCompleted: 0,
      runsWon: 0,
      biomeTime: {},
      weaponDamage: {},
      nightBossKills: 0,
      fogKills: 0,
      hardcoreWins: 0,
      hardcoreStage: 0,
      hardcoreChampionKills: 0,
      lightWins: 0,
      lightStage: 0,
      lightChampionKills: 0,
      dailyStreak: 0,
      lastDailyClaimDate: '',
      titleIndex: -1,
      chevrons: 0,
      classId: 'none',
    };
  }

  save(data: SaveData): SaveData {
    const stamped: SaveData = { ...data, savedAt: Date.now() };
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(stamped));
    } catch {
      // Private mode / storage quota: meta progression is optional.
    }
    return stamped;
  }

  addGold(earned: number, time: number, kills: number): SaveData {
    const current = this.load();
    const gain = Math.max(0, Math.floor(earned));
    const next: SaveData = {
      ...current,
      gold: current.gold + gain,
      bestTime: Math.max(current.bestTime, time),
      bestKills: Math.max(current.bestKills, kills),
      totalGoldEarned: current.totalGoldEarned + gain,
    };
    this.save(next);
    return next;
  }

  /** Deducts gold and increments a meta upgrade. Returns null if unaffordable. */
  buyMeta(id: string, cost: number, maxLevel: number): SaveData | null {
    const current = this.load();
    const level = current.meta[id] ?? 0;
    if (level >= maxLevel || current.gold < cost) return null;

    const next: SaveData = {
      ...current,
      gold: current.gold - cost,
      meta: { ...current.meta, [id]: level + 1 },
    };
    this.save(next);
    return next;
  }

  setMuted(muted: boolean): SaveData {
    const current = this.load();
    const next: SaveData = { ...current, muted };
    this.save(next);
    return next;
  }

  setWeeklyActive(active: boolean): SaveData {
    const current = this.load();
    const weekly = normalizeWeekly(current.weekly);
    if (weekly.claimed) return current;
    const next: SaveData = {
      ...current,
      weekly: { ...weekly, active },
    };
    this.save(next);
    return next;
  }

  completeWeeklyContract(
    rewardGold: number,
    rewardMedals: number,
  ): SaveData {
    const current = this.load();
    const weekly = normalizeWeekly(current.weekly);
    if (!weekly.active || weekly.claimed) return current;
    const next: SaveData = {
      ...current,
      gold: current.gold + Math.max(0, Math.floor(rewardGold)),
      medals: current.medals + Math.max(0, Math.floor(rewardMedals)),
      weekly: { ...weekly, active: false, claimed: true },
    };
    this.save(next);
    return next;
  }

  updateSettings(settings: Partial<GameSettings>): SaveData {
    const current = this.load();
    const next: SaveData = {
      ...current,
      settings: normalizeSettings({ ...current.settings, ...settings }),
    };
    this.save(next);
    return next;
  }

  recordVictory(stage: number, mode: GameMode = 'normal'): SaveData {
    const current = this.load();
    const hardcore = mode === 'hardcore';
    const light = mode === 'light';
    const next: SaveData = {
      ...current,
      stage: Math.max(current.stage, stage + 1),
      hardcoreUnlocked: true,
      runsWon: current.runsWon + 1,
      hardcoreWins: current.hardcoreWins + (hardcore ? 1 : 0),
      hardcoreStage: hardcore
        ? Math.max(current.hardcoreStage, stage)
        : current.hardcoreStage,
      hardcoreChampionKills:
        current.hardcoreChampionKills + (hardcore ? 1 : 0),
      lightWins: current.lightWins + (light ? 1 : 0),
      lightStage: light
        ? Math.max(current.lightStage, stage)
        : current.lightStage,
      lightChampionKills:
        current.lightChampionKills + (light ? 1 : 0),
    };
    this.save(next);
    return next;
  }

  /** Wipes progression and the legacy save. Audio and interface settings stay. */
  resetProgress(): SaveData {
    const current = this.load();
    const next: SaveData = {
      ...DEFAULT_SAVE,
      settings: { ...current.settings },
      muted: current.muted,
      meta: {},
      codex: createCodex(),
      daily: createDaily(),
    };
    try {
      this.storage.removeItem(LEGACY_KEY);
    } catch {
      // Storage may be read-only; the v2 save is still overwritten below.
    }
    this.save(next);
    return next;
  }

  addChevron(): SaveData {
    const current = this.load();
    if (current.chevrons >= 6) return current;
    const next = { ...current, chevrons: current.chevrons + 1 };
    this.save(next);
    return next;
  }

  /** Marks the first-run tutorial as finished or skipped. */
  setTutorialDone(): SaveData {
    const current = this.load();
    if (current.tutorialDone) return current;
    return this.save({ ...current, tutorialDone: true });
  }

  /** +1 chevron for a rewarded ad: once per day, never above the cap. */
  grantAdChevron(today: string): SaveData {
    const current = this.load();
    if (current.chevrons >= 6 || current.lastAdChevronDate === today) {
      return current;
    }
    return this.save({
      ...current,
      chevrons: current.chevrons + 1,
      lastAdChevronDate: today,
    });
  }

  spendChevrons(amount: number): SaveData | null {
    const current = this.load();
    if (current.chevrons < amount) return null;
    const next = { ...current, chevrons: current.chevrons - amount };
    this.save(next);
    return next;
  }

  setClass(id: ClassId): SaveData {
    const safe = CLASS_IDS.includes(id) ? id : 'none';
    const current = this.load();
    const next = { ...current, classId: safe };
    this.save(next);
    return next;
  }

  setTitle(index: number): SaveData {
    const current = this.load();
    const next: SaveData = {
      ...current,
      titleIndex: Math.max(0, Math.min(6, Math.floor(index))),
    };
    this.save(next);
    return next;
  }

  mergeCodex(codex: CodexData): SaveData {
    const current = this.load();
    const next: SaveData = {
      ...current,
      codex: mergeCodex(current.codex, codex),
    };
    this.save(next);
    return next;
  }

  takeMedals(): number {
    const current = this.load();
    if (current.medals <= 0) return 0;
    this.save({ ...current, medals: 0 });
    return current.medals;
  }

  private read(key: string): Partial<SaveData> | null {
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed as Partial<SaveData>;
    } catch {
      return null;
    }
  }

  private normalize(parsed: Partial<SaveData>): SaveData {
    return {
      version: 2,
      gold: Math.floor(nonNegative(parsed.gold, 0)),
      bestTime: nonNegative(parsed.bestTime, 0),
      bestKills: Math.floor(nonNegative(parsed.bestKills, 0)),
      meta: readMeta(parsed.meta),
      muted: parsed.muted === true,
      stage: Math.max(1, Math.floor(nonNegative(parsed.stage, 1))),
      hardcoreUnlocked: parsed.hardcoreUnlocked === true,
      settings: normalizeSettings(parsed.settings),
      codex: normalizeCodex(parsed.codex),
      medals: Math.floor(nonNegative(parsed.medals, 0)),
      daily: normalizeDaily(parsed.daily),
      weekly: normalizeWeekly(parsed.weekly),
      totalGoldEarned: Math.floor(
        nonNegative(parsed.totalGoldEarned, 0),
      ),
      totalMedalsEarned: Math.floor(
        nonNegative(parsed.totalMedalsEarned, 0),
      ),
      tasksCompleted: Math.floor(nonNegative(parsed.tasksCompleted, 0)),
      runsWon: Math.floor(nonNegative(parsed.runsWon, 0)),
      biomeTime: readCounts(parsed.biomeTime),
      weaponDamage: readCounts(parsed.weaponDamage),
      nightBossKills: Math.floor(nonNegative(parsed.nightBossKills, 0)),
      fogKills: Math.floor(nonNegative(parsed.fogKills, 0)),
      hardcoreWins: Math.floor(nonNegative(parsed.hardcoreWins, 0)),
      hardcoreStage: Math.floor(nonNegative(parsed.hardcoreStage, 0)),
      hardcoreChampionKills: Math.floor(
        nonNegative(parsed.hardcoreChampionKills, 0),
      ),
      lightWins: Math.floor(nonNegative(parsed.lightWins, 0)),
      lightStage: Math.floor(nonNegative(parsed.lightStage, 0)),
      lightChampionKills: Math.floor(
        nonNegative(parsed.lightChampionKills, 0),
      ),
      dailyStreak: Math.floor(nonNegative(parsed.dailyStreak, 0)),
      lastDailyClaimDate:
        typeof parsed.lastDailyClaimDate === 'string'
          ? parsed.lastDailyClaimDate
          : '',
      titleIndex:
        typeof parsed.titleIndex === 'number' &&
        Number.isFinite(parsed.titleIndex) &&
        parsed.titleIndex >= 0
          ? Math.min(6, Math.floor(parsed.titleIndex))
          : -1,
      chevrons: Math.min(6, Math.floor(nonNegative(parsed.chevrons, 0))),
      classId: normalizeClassId(parsed.classId),
      savedAt: Math.floor(nonNegative(parsed.savedAt, 0)),
      tutorialDone: parsed.tutorialDone === true,
      lastAdChevronDate:
        typeof parsed.lastAdChevronDate === 'string'
          ? parsed.lastAdChevronDate
          : '',
    };
  }
}
