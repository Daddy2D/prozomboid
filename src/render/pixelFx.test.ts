import { describe, expect, it } from 'vitest';
import { effectDuration, frameIndex, sheetRect } from './pixelFx';

describe('pixelFx pure helpers', () => {
  it('считает кадр по времени и упирается в последний', () => {
    expect(frameIndex(0, 30, 10)).toBe(0);
    expect(frameIndex(0.5, 30, 10)).toBe(9);
    expect(frameIndex(9, 30, 10)).toBe(9);
  });

  it('берёт прямоугольник кадра из сетки', () => {
    expect(sheetRect(0, 152, 100, 6)).toEqual({ sx: 0, sy: 0 });
    expect(sheetRect(3, 152, 100, 6)).toEqual({ sx: 456, sy: 0 });
    expect(sheetRect(7, 152, 100, 6)).toEqual({ sx: 152, sy: 100 });
  });

  it('знает длительность эффекта', () => {
    expect(effectDuration(43, 30)).toBeCloseTo(43 / 30);
  });
});
