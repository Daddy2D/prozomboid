import { describe, expect, it } from 'vitest';
import { frameAt } from './characterSprites';

describe('character sprite frame', () => {
  it('перебирает кадры по времени и зацикливается', () => {
    expect(frameAt(0, [100, 100], 2)).toBe(0);
    expect(frameAt(0.12, [100, 100], 2)).toBe(1);
    expect(frameAt(0.25, [100, 100], 2)).toBe(0);
  });

  it('учитывает разную длительность кадров', () => {
    expect(frameAt(0.15, [100, 200], 2)).toBe(1);
    expect(frameAt(0.35, [100, 200], 2)).toBe(0);
  });
});
