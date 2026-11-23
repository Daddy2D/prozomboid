import { describe, expect, it } from 'vitest';
import { Effects } from './Effects';

describe('damage number aggregation', () => {
  it('sums hits on the same target into one number', () => {
    const effects = new Effects();

    effects.damageNumber(10, 10, 5, '#e6ddc4', 12, 1);
    effects.damageNumber(20, 10, 7, '#e6ddc4', 12, 1);

    expect(effects.textSnapshot()).toHaveLength(0);
    effects.update(0.1);
    expect(effects.textSnapshot()).toHaveLength(0);
    effects.update(0.2);

    expect(effects.textSnapshot()).toHaveLength(1);
    expect(effects.textSnapshot()[0]?.text).toBe('12');
  });

  it('keeps different targets separate', () => {
    const effects = new Effects();

    effects.damageNumber(0, 0, 5, '#e6ddc4', 12, 1);
    effects.damageNumber(40, 0, 7, '#e6ddc4', 12, 2);
    effects.update(0.3);

    expect(effects.textSnapshot()).toHaveLength(2);
    expect(effects.textSnapshot().map((text) => text.text).sort()).toEqual([
      '5',
      '7',
    ]);
  });

  it('shows unkeyed damage immediately', () => {
    const effects = new Effects();

    effects.damageText(0, 0, '-5', '#b3261e', 16);

    expect(effects.textSnapshot()).toHaveLength(1);
  });

  it('caps the number of visible damage texts', () => {
    const effects = new Effects();

    for (let index = 0; index < 60; index += 1) {
      effects.damageNumber(index, 0, 3, '#e6ddc4', 12, index);
    }
    effects.update(0.3);

    expect(effects.textSnapshot().length).toBeLessThanOrEqual(40);
  });

  it('respects the damage-number accessibility setting', () => {
    const effects = new Effects();
    effects.setDamageNumbers(false);

    effects.damageNumber(0, 0, 5, '#e6ddc4', 12, 1);
    effects.update(0.3);

    expect(effects.textSnapshot()).toHaveLength(0);
  });
});
