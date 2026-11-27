import { describe, expect, it } from 'vitest';
import { createCodex } from '@/core/save/Codex';
import { createDaily } from '@/core/save/Daily';
import type { SaveData } from '@/core/save/SaveStore';
import { DEFAULT_SETTINGS } from '@/core/settings';
import {
  ACHIEVEMENTS,
  achievedTiers,
  newlyUnlockedAchievements,
  rankIndexForTiers,
  totalTiersAvailable,
  totalTiersUnlocked,
} from './achievements';

function baseSave(): SaveData {
  return {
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
  };
}

describe('achievements', () => {
  it('has per-zombie, per-boss, biome, weapon and progress achievements', () => {
    expect(ACHIEVEMENTS).toHaveLength(69);
    expect(totalTiersAvailable()).toBe(341);
    expect(ACHIEVEMENTS.filter((a) => a.category === 'zombies')).toHaveLength(12);
    expect(ACHIEVEMENTS.filter((a) => a.category === 'bosses')).toHaveLength(7);
    expect(ACHIEVEMENTS.filter((a) => a.category === 'biomes')).toHaveLength(13);
    expect(ACHIEVEMENTS.filter((a) => a.category === 'weapons')).toHaveLength(22);
    expect(ACHIEVEMENTS.filter((a) => a.category === 'light')).toHaveLength(3);
  });

  it('counts tiers from lifetime counters', () => {
    const save = baseSave();
    save.codex.enemies.walker = 250;
    save.codex.enemies.butcher = 5;
    save.runsWon = 1;
    save.tasksCompleted = 10;
    save.totalMedalsEarned = 50;
    save.totalGoldEarned = 25000;

    const walker = ACHIEVEMENTS.find((a) => a.id === 'zombie:walker');
    const butcher = ACHIEVEMENTS.find((a) => a.id === 'boss:butcher');
    const victories = ACHIEVEMENTS.find((a) => a.id === 'progress:victories');
    const tasks = ACHIEVEMENTS.find((a) => a.id === 'progress:tasks');
    const medals = ACHIEVEMENTS.find((a) => a.id === 'progress:medals');
    const coins = ACHIEVEMENTS.find((a) => a.id === 'progress:coins');

    expect(walker && achievedTiers(walker, save)).toBe(2);
    expect(butcher && achievedTiers(butcher, save)).toBe(2);
    expect(victories && achievedTiers(victories, save)).toBe(1);
    expect(tasks && achievedTiers(tasks, save)).toBe(2);
    expect(medals && achievedTiers(medals, save)).toBe(2);
    expect(coins && achievedTiers(coins, save)).toBe(2);
    expect(totalTiersUnlocked(save)).toBe(11);
    expect(rankIndexForTiers(0)).toBe(0);
    expect(rankIndexForTiers(60)).toBe(3);
    expect(rankIndexForTiers(335)).toBe(6);
  });

  it('tracks evolution and rare cache discoveries', () => {
    const save = baseSave();
    save.codex.weapons.shkval = 1;
    save.codex.weapons.kartech = 1;
    save.codex.rareDrops = ['quarantine_cache'];

    const evolutions = ACHIEVEMENTS.find((a) => a.id === 'rare:evolutions');
    const cache = ACHIEVEMENTS.find((a) => a.id === 'rare:cache');

    expect(evolutions && achievedTiers(evolutions, save)).toBe(1);
    expect(cache && achievedTiers(cache, save)).toBe(1);
  });

  it('reports newly unlocked tiers for notifications', () => {
    const before = baseSave();
    const after = baseSave();
    after.codex.enemies.walker = 250;
    after.runsWon = 1;

    const unlocks = newlyUnlockedAchievements(before, after);
    expect(unlocks).toHaveLength(3);
    expect(unlocks.map((unlock) => unlock.achievement.id)).toEqual(
      expect.arrayContaining(['zombie:walker', 'progress:victories']),
    );
    expect(unlocks.filter((unlock) => unlock.achievement.id === 'zombie:walker')).toHaveLength(2);
  });
});
