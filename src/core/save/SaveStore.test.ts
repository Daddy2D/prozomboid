import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveStore } from './SaveStore';

class MemoryStorage {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  clear(): void {
    this.data.clear();
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SaveStore', () => {
  it('migrates a v1 save without losing gold or records', () => {
    storage.setItem(
      'prozomboid.save.v1',
      JSON.stringify({ version: 1, gold: 420, bestTime: 91.5, bestKills: 77 }),
    );

    const save = new SaveStore().load();
    expect(save).toMatchObject({
      version: 2,
      gold: 420,
      bestTime: 91.5,
      bestKills: 77,
      meta: {},
      muted: false,
    });
  });

  it('buys meta levels and rejects unaffordable or maxed purchases', () => {
    storage.setItem(
      'prozomboid.save.v2',
      JSON.stringify({ version: 2, gold: 100, bestTime: 0, bestKills: 0, meta: {}, muted: false }),
    );

    const store = new SaveStore();
    const bought = store.buyMeta('damage', 40, 5);
    expect(bought?.gold).toBe(60);
    expect(bought?.meta.damage).toBe(1);

    expect(store.buyMeta('damage', 100, 5)).toBeNull();

    storage.setItem(
      'prozomboid.save.v2',
      JSON.stringify({ version: 2, gold: 100, bestTime: 0, bestKills: 0, meta: { damage: 5 }, muted: false }),
    );
    expect(store.buyMeta('damage', 1, 5)).toBeNull();
  });

  it('preserves purchases and mute across run rewards', () => {
    const store = new SaveStore();
    store.save({
      version: 2,
      gold: 50,
      bestTime: 10,
      bestKills: 5,
      meta: { armor: 2 },
      muted: true,
      stage: 1,
      hardcoreUnlocked: false,
      settings: {
        music: 0.7,
        sfx: 0.8,
        screenShake: true,
        damageNumbers: true,
        particleDensity: 1,
        flashReduction: false,
        uiScale: 1,
        colorblind: false,
        quality: 'high',
        language: 'ru',
      },
      codex: {
        weapons: {},
        enemies: {},
        biomes: [],
        bosses: [],
        bossesDefeated: [],
      },
      medals: 0,
      daily: { date: '', progress: {}, claimed: [], lightTasks: [] },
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
      titleIndex: 0,
      chevrons: 0,
      classId: 'none',
      savedAt: 0,
      tutorialDone: false,
      lastAdChevronDate: '',
    });

    const afterRun = store.addGold(30, 120, 40);
    expect(afterRun.gold).toBe(80);
    expect(afterRun.meta.armor).toBe(2);
    expect(afterRun.muted).toBe(true);
    expect(afterRun.bestTime).toBe(120);

    const muted = store.setMuted(false);
    expect(muted.muted).toBe(false);
    expect(muted.meta.armor).toBe(2);
  });

  it('persists and normalizes game settings', () => {
    const store = new SaveStore();
    const updated = store.updateSettings({
      music: 0.25,
      sfx: 1.5,
      screenShake: false,
      damageNumbers: false,
      language: 'en',
    });

    expect(updated.settings.music).toBe(0.25);
    expect(updated.settings.sfx).toBe(1);
    expect(updated.settings.screenShake).toBe(false);
    expect(updated.settings.damageNumbers).toBe(false);
    expect(updated.settings.language).toBe('en');

    const loaded = store.load();
    expect(loaded.settings).toEqual(updated.settings);
  });

  it('fills default settings for older saves', () => {
    storage.setItem(
      'prozomboid.save.v2',
      JSON.stringify({
        version: 2,
        gold: 10,
        bestTime: 0,
        bestKills: 0,
        meta: {},
        muted: false,
      }),
    );

    const save = new SaveStore().load();
    expect(save.settings.language).toBe('ru');
    expect(save.settings.music).toBeGreaterThan(0);
    expect(save.settings.screenShake).toBe(true);
  });

  it('banks and consumes daily medals', () => {
    const store = new SaveStore();
    const current = store.load();
    store.save({ ...current, medals: 2 });
    expect(store.takeMedals()).toBe(2);
    expect(store.load().medals).toBe(0);
  });

  it('resets daily progress when the UTC date changes', () => {
    const store = new SaveStore();
    const current = store.load();
    store.save({
      ...current,
      daily: {
        date: '2000-01-01',
        progress: { 'd-hunt-center': 50 },
        claimed: [],
        lightTasks: [],
      },
    });
    const loaded = store.load();
    expect(loaded.daily.date).not.toBe('2000-01-01');
    expect(loaded.daily.progress).toEqual({});
  });

  it('merges codex discoveries and keeps the highest counters', () => {
    const store = new SaveStore();
    store.mergeCodex({
      weapons: { pistol: 3 },
      enemies: { walker: 10 },
      biomes: ['center'],
      bosses: ['butcher'],
      bossesDefeated: [],
    });
    const merged = store.mergeCodex({
      weapons: { pistol: 2, shotgun: 1 },
      enemies: { walker: 7, runner: 4 },
      biomes: ['center', 'industrial'],
      bosses: ['butcher', 'pyromancer'],
      bossesDefeated: ['butcher'],
      rareDrops: ['quarantine_cache'],
    });

    expect(merged.codex.weapons.pistol).toBe(3);
    expect(merged.codex.weapons.shotgun).toBe(1);
    expect(merged.codex.enemies.walker).toBe(10);
    expect(merged.codex.enemies.runner).toBe(4);
    expect(merged.codex.biomes).toEqual(['center', 'industrial']);
    expect(merged.codex.bosses).toEqual(['butcher', 'pyromancer']);
    expect(merged.codex.bossesDefeated).toEqual(['butcher']);
    expect(merged.codex.rareDrops).toEqual(['quarantine_cache']);
  });

  it('activates and completes a weekly contract only once', () => {
    const store = new SaveStore();
    const active = store.setWeeklyActive(true);
    expect(active.weekly?.active).toBe(true);

    const completed = store.completeWeeklyContract(100, 2);
    expect(completed.gold).toBe(100);
    expect(completed.medals).toBe(2);
    expect(completed.weekly?.claimed).toBe(true);
    expect(completed.weekly?.active).toBe(false);

    const again = store.completeWeeklyContract(100, 2);
    expect(again.gold).toBe(100);
    expect(again.medals).toBe(2);
  });

  it('falls back to v1 when the v2 payload is corrupted', () => {
    storage.setItem('prozomboid.save.v2', '{not json');
    storage.setItem(
      'prozomboid.save.v1',
      JSON.stringify({ version: 1, gold: 12, bestTime: 3, bestKills: 4 }),
    );

    expect(new SaveStore().load().gold).toBe(12);
  });

  it('records a victory, advances the stage and unlocks hardcore', () => {
    const store = new SaveStore();
    store.save({
      version: 2,
      gold: 100,
      bestTime: 60,
      bestKills: 50,
      meta: { damage: 2 },
      muted: false,
      stage: 1,
      hardcoreUnlocked: false,
      settings: {
        music: 0.7,
        sfx: 0.8,
        screenShake: true,
        damageNumbers: true,
        particleDensity: 1,
        flashReduction: false,
        uiScale: 1,
        colorblind: false,
        quality: 'high',
        language: 'ru',
      },
      codex: {
        weapons: {},
        enemies: {},
        biomes: [],
        bosses: [],
        bossesDefeated: [],
      },
      medals: 0,
      daily: { date: '', progress: {}, claimed: [], lightTasks: [] },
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
      titleIndex: 0,
      chevrons: 0,
      classId: 'none',
      savedAt: 0,
      tutorialDone: false,
      lastAdChevronDate: '',
    });

    const next = store.recordVictory(1, 'hardcore');
    expect(next.stage).toBe(2);
    expect(next.hardcoreUnlocked).toBe(true);
    expect(next.gold).toBe(100);
    expect(next.meta.damage).toBe(2);
    expect(next.hardcoreWins).toBe(1);
    expect(next.hardcoreStage).toBe(1);
    expect(next.hardcoreChampionKills).toBe(1);
    expect(store.setTitle(2).titleIndex).toBe(2);

    const light = store.recordVictory(1, 'light');
    expect(light.lightWins).toBe(1);
    expect(light.lightStage).toBe(1);
    expect(light.lightChampionKills).toBe(1);
    expect(light.hardcoreWins).toBe(1);
  });

  it('stores chevrons and the selected class', () => {
    const store = new SaveStore();
    for (let index = 0; index < 10; index += 1) store.addChevron();
    expect(store.load().chevrons).toBe(6);
    expect(store.spendChevrons(3)?.chevrons).toBe(3);
    expect(store.spendChevrons(4)).toBeNull();
    expect(store.setClass('engineer').classId).toBe('engineer');
    expect(store.resetProgress().chevrons).toBe(0);
    expect(store.load().classId).toBe('none');
  });

  it('рекламный шеврон выдаётся раз в день и не выше потолка', () => {
    const store = new SaveStore();
    expect(store.grantAdChevron('2026-11-24').chevrons).toBe(1);
    expect(store.grantAdChevron('2026-11-24').chevrons).toBe(1);
    expect(store.grantAdChevron('2026-11-25').chevrons).toBe(2);

    storage.setItem(
      'prozomboid.save.v2',
      JSON.stringify({
        version: 2,
        chevrons: 6,
        lastAdChevronDate: '',
        savedAt: 1,
      }),
    );
    expect(store.grantAdChevron('2026-11-26').chevrons).toBe(6);
  });

  it('wipes progression but keeps audio and interface settings', () => {
    const store = new SaveStore();
    const before = store.load();
    store.save({
      ...before,
      gold: 900,
      stage: 4,
      hardcoreUnlocked: true,
      meta: { damage: 2 },
      muted: true,
      settings: { ...before.settings, language: 'en', music: 0.4 },
      dailyStreak: 5,
      lightWins: 3,
      titleIndex: 2,
    });

    const after = store.resetProgress();
    expect(after.gold).toBe(0);
    expect(after.stage).toBe(1);
    expect(after.hardcoreUnlocked).toBe(false);
    expect(after.meta).toEqual({});
    expect(after.dailyStreak).toBe(0);
    expect(after.lightWins).toBe(0);
    expect(after.titleIndex).toBe(-1);
    expect(after.settings.language).toBe('en');
    expect(after.settings.music).toBe(0.4);
    expect(after.muted).toBe(true);
  });

  it('новый сейв содержит поля рекламы и обучения', () => {
    const save = new SaveStore().load();
    expect(save.tutorialDone).toBe(false);
    expect(save.lastAdChevronDate).toBe('');
    expect(save.savedAt).toBe(0);
  });

  it('save проставляет свежую метку записи', () => {
    const store = new SaveStore();
    const next = store.save({ ...store.load(), gold: 5 });
    expect(next.savedAt).toBeGreaterThan(0);
    expect(store.load().gold).toBe(5);
  });

  it('старый сейв без новых полей нормализуется', () => {
    storage.setItem(
      'prozomboid.save.v2',
      JSON.stringify({ version: 2, gold: 3 }),
    );
    const save = new SaveStore().load();
    expect(save.tutorialDone).toBe(false);
    expect(save.lastAdChevronDate).toBe('');
  });
});
