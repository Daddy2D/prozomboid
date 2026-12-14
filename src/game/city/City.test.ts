import { describe, expect, it } from 'vitest';
import { CITY } from '@/app/config';
import { BIOMES } from './biomes';
import { City, type Building } from './City';

function buildingsOf(city: City): Building[] {
  return city
    .collectVisible(-3200, -3200, 3200, 3200, [])
    .flatMap((cell) => cell.buildings);
}

describe('City', () => {
  it('generates the same layout for the same seed', () => {
    const first = new City(42);
    const second = new City(42);
    first.ensureAround(0, 0, 2200);
    second.ensureAround(0, 0, 2200);

    const shape = (city: City) =>
      city.collectVisible(-2200, -2200, 2200, 2200, []).map((cell) => ({
        kind: cell.kind,
        buildings: cell.buildings.map((building) => ({
          kind: building.kind,
          x: building.x,
          y: building.y,
          rects: building.rects,
          roof: building.roof,
        })),
      }));

    expect(shape(first)).toEqual(shape(second));
  });

  it('красит крыши по палитре биома', () => {
    const city = new City(7);
    city.ensureAround(-1400, -1400, 1600);
    const cells = city
      .collectVisible(-3000, -3000, 200, 200, [])
      .filter((cell) => cell.biome !== 'center' && cell.buildings.length > 0);
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      for (const building of cell.buildings) {
        expect(BIOMES[cell.biome].roofs).toContain(building.roof);
      }
    }
  });

  it('keeps every footprint on the tile grid inside its city lot', () => {
    const city = new City(7);
    city.ensureAround(0, 0, 2400);
    const buildings = buildingsOf(city);

    expect(buildings.length).toBeGreaterThan(5);

    for (const building of buildings) {
      const cellX = Math.floor(building.x / CITY.cell) * CITY.cell;
      const cellY = Math.floor(building.y / CITY.cell) * CITY.cell;
      const lotLeft = cellX + CITY.road;
      const lotTop = cellY + CITY.road;
      const lotRight = lotLeft + CITY.cell - CITY.road * 2;
      const lotBottom = lotTop + CITY.cell - CITY.road * 2;

      expect(building.rects.length).toBeGreaterThan(0);
      for (const rect of building.rects) {
        expect(Math.abs(rect.x % CITY.tile)).toBe(0);
        expect(Math.abs(rect.y % CITY.tile)).toBe(0);
        expect(Math.abs(rect.w % CITY.tile)).toBe(0);
        expect(Math.abs(rect.h % CITY.tile)).toBe(0);
        expect(rect.x).toBeGreaterThanOrEqual(lotLeft);
        expect(rect.y).toBeGreaterThanOrEqual(lotTop);
        expect(rect.x + rect.w).toBeLessThanOrEqual(lotRight);
        expect(rect.y + rect.h).toBeLessThanOrEqual(lotBottom);
      }

      // Building-local tile rectangles are the future tileset descriptors.
      expect(building.tiles.length).toBe(building.rects.length);
      for (const tile of building.tiles) {
        expect(tile.x).toBeGreaterThanOrEqual(0);
        expect(tile.y).toBeGreaterThanOrEqual(0);
        expect(tile.w).toBeGreaterThan(0);
        expect(tile.h).toBeGreaterThan(0);
      }
    }
  });

  it('assigns every cell to a biome and maps world points to districts', () => {
    const city = new City(99);
    city.ensureAround(0, 0, 2400);
    const cells = city.collectVisible(-2400, -2400, 2400, 2400, []);

    expect(cells.length).toBeGreaterThan(10);
    for (const cell of cells) {
      expect(cell.biome).toBe(
        city.biomeAt(cell.x + CITY.cell / 2, cell.y + CITY.cell / 2),
      );
    }

    expect(city.biomeAt(0, 0)).toBe('center');
    expect(city.biomeAt(-1400, -1400)).toBe('industrial');
    expect(city.biomeAt(1400, -1400)).toBe('metro');
    expect(city.biomeAt(-1400, 1400)).toBe('cemetery');
    expect(city.biomeAt(1400, 1400)).toBe('quarantine');
    expect(city.biomeAt(-2800, 0)).toBe('harbor');
  });

  it('fills the harbor with water and keeps narrow bridges dry', () => {
    const city = new City(5);
    city.ensureAround(-2800, 0, 1400);
    const cells = city.collectVisible(-4200, -1400, -1400, 1400, []);
    const cell = cells.find((candidate) => candidate.biome === 'harbor');
    expect(cell).toBeDefined();
    if (!cell) return;

    expect(cell.kind).toBe('harbor');
    expect(cell.bridges.length).toBeGreaterThanOrEqual(2);
    const bridge = cell.bridges[0];
    expect(bridge).toBeDefined();
    if (!bridge) return;

    expect(
      city.isWater(bridge.x + bridge.w / 2, bridge.y + bridge.h / 2),
    ).toBe(false);
    expect(city.isWater(cell.x + 20, cell.y + 20)).toBe(true);
  });

  it('builds denser industrial blocks with cross-lot connectors', () => {
    const city = new City(7);
    city.ensureAround(-1400, -1400, 1200);
    const cells = city.collectVisible(-2600, -2600, -200, -200, []);
    const industrial = cells.filter((cell) => cell.biome === 'industrial');

    const connector = industrial.find(
      (cell) => cell.connectors.length > 0,
    )?.connectors[0];
    expect(connector).toBeDefined();
    expect(
      industrial.some(
        (cell) => cell.kind === 'industrial' && cell.buildings.length >= 3,
      ),
    ).toBe(true);
    if (connector) {
      expect(
        city.overlaps(
          connector.x + connector.w / 2,
          connector.y + connector.h / 2,
          2,
        ),
      ).toBe(true);
    }
  });

  it('makes cemetery crosses solid for actors but transparent to projectiles', () => {
    const city = new City(11);
    city.ensureAround(-1400, 1400, 1200);
    const cells = city.collectVisible(-2600, 200, -200, 2600, []);
    const cell = cells.find((candidate) => candidate.crosses.length > 0);
    expect(cell).toBeDefined();
    if (!cell) return;

    const cross = cell.crosses[0];
    const x = cross.x + cross.w / 2;
    const y = cross.y + cross.h / 2;
    expect(city.overlaps(x, y, 2)).toBe(true);
    expect(city.overlaps(x, y, 2, 'projectile')).toBe(false);
  });

  it('makes quarantine wire block zombies but not the player or shots', () => {
    const city = new City(13);
    city.ensureAround(1400, 1400, 1200);
    const cells = city.collectVisible(200, 200, 2600, 2600, []);
    const cell = cells.find((candidate) => candidate.wire.length > 0);
    expect(cell).toBeDefined();
    if (!cell) return;

    const segment = cell.wire[0];
    const x = segment.x + segment.w / 2;
    const y = segment.y + segment.h / 2;
    expect(city.overlapsWire(x, y, 2)).toBe(true);
    expect(city.overlaps(x, y, 2, 'player')).toBe(false);
    expect(city.overlaps(x, y, 2, 'projectile')).toBe(false);
    expect(city.overlaps(x, y, 2, 'solid')).toBe(true);
  });

  it('leaves the spawn intersection open', () => {
    const city = new City(123);
    city.ensureAround(0, 0, CITY.ensureRadius);
    expect(city.overlaps(0, 0, 14)).toBe(false);
  });

  it('blocks movement into a wall and still allows sliding along it', () => {
    const city = new City(7);
    city.ensureAround(0, 0, 2400);
    const radius = 14;

    let probe: { x: number; y: number } | null = null;
    for (const building of buildingsOf(city)) {
      for (const rect of building.rects) {
        const y = rect.y + rect.h / 2;
        const x = rect.x - radius - 0.4;
        if (
          !city.overlaps(x, y, radius) &&
          city.overlaps(x + 1.2, y, radius) &&
          !city.overlaps(x, y + 10, radius)
        ) {
          probe = { x, y };
          break;
        }
      }
      if (probe) break;
    }

    expect(probe).not.toBeNull();
    if (!probe) return;

    const intoWall = city.moveCircle(probe.x, probe.y, 4, 0, radius);
    expect(intoWall.blocked).toBe(true);
    expect(intoWall.x).toBe(probe.x);

    const slide = city.moveCircle(probe.x, probe.y, 0, 10, radius);
    expect(slide.blocked).toBe(false);
    expect(slide.y).toBeCloseTo(probe.y + 10);

    const away = city.moveCircle(probe.x, probe.y, -10, 0, radius);
    expect(away.x).toBeCloseTo(probe.x - 10);
  });
});
