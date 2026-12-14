import { describe, expect, it } from 'vitest';
import { bufferSize, snapToPixel, worldScale } from './pixelScale';

describe('pixelScale', () => {
  it('считает буфер мира из CSS-размера', () => {
    expect(bufferSize(1270, 630)).toEqual({ width: 635, height: 315 });
    expect(bufferSize(1, 1)).toEqual({ width: 1, height: 1 });
  });

  it('переводит мир в пиксели буфера', () => {
    expect(worldScale(1)).toBeCloseTo(0.5);
    expect(worldScale(2)).toBeCloseTo(1);
  });

  it('привязывает камеру к пиксельной сетке', () => {
    expect(snapToPixel(10.3, 0.5)).toBeCloseTo(10.5);
    expect(snapToPixel(10.2, 0.5)).toBeCloseTo(10);
    expect(snapToPixel(-3.1, 0.5)).toBeCloseTo(-3);
  });
});
