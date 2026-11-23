import { describe, expect, it } from 'vitest';
import { isoWeekKey } from '@/core/save/Weekly';
import { CONTRACTS, contractForWeek } from './contracts';
import { STAGE_MODIFIERS } from './stageModifiers';

describe('weekly contracts', () => {
  it('returns a stable contract for the same week', () => {
    const date = new Date('2026-11-22T12:00:00Z');
    expect(isoWeekKey(date)).toMatch(/^\d{4}-W\d{2}$/);
    expect(contractForWeek(date)).toBe(contractForWeek(date));
  });

  it('defines valid modifiers and rewards for every contract', () => {
    for (const contract of CONTRACTS) {
      expect(contract.modifierIds.length).toBeGreaterThanOrEqual(2);
      expect(contract.rewardGold).toBeGreaterThan(0);
      expect(contract.rewardMedals).toBeGreaterThan(0);
      for (const id of contract.modifierIds) {
        expect(STAGE_MODIFIERS[id]).toBeDefined();
      }
    }
  });
});
