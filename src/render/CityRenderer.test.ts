import { describe, expect, it } from 'vitest';
import { City, CITY_LAYOUT } from '@/game/city/City';
import { CELL_CACHE_LIMIT, cellIntersectsView } from './CityRenderer';

const CELL = CITY_LAYOUT.cell;

function paintedCells(width: number, height: number): {
  collected: number;
  painted: number;
} {
  const city = new City(7);
  city.ensureAround(0, 0, 3000);
  const left = -width / 2;
  const top = -height / 2;
  const right = width / 2;
  const bottom = height / 2;
  const collected = city.collectVisible(
    left - CELL,
    top - CELL,
    right + CELL,
    bottom + CELL,
    [],
  );
  return {
    collected: collected.length,
    painted: collected.filter((cell) =>
      cellIntersectsView(cell, left, top, right, bottom),
    ).length,
  };
}

describe('city cell cache', () => {
  it('paints only cells that reach the viewport, not the one-cell padding', () => {
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
      [3840, 2160],
    ]) {
      const { collected, painted } = paintedCells(width, height);
      expect(painted).toBeGreaterThan(0);
      expect(painted).toBeLessThan(collected);
      expect(painted).toBeLessThanOrEqual(CELL_CACHE_LIMIT);
    }
  });
});
