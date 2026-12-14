import { CITY } from '@/app/config';
import { Random } from '@/core/math/Random';
import { BIOMES, biomeAt, type BiomeId } from '@/game/city/biomes';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tile-space rectangle local to a building. Values are multiples of one tile. */
export interface TileRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BuildingKind =
  | 'house'
  | 'apartment'
  | 'shop'
  | 'warehouse'
  | 'ruin'
  | 'kiosk'
  | 'courtyard'
  | 'factory'
  | 'station'
  | 'chapel'
  | 'tent';

export interface Building {
  id: number;
  kind: BuildingKind;
  /** Footprint bounds in world units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Collision/rendering rectangles. Adjacent rectangles form L/U/T shapes. */
  rects: Rect[];
  /** Same footprint in building-local tile coordinates, ready for a tileset. */
  tiles: TileRect[];
  roof: string;
  accent: string;
  seed: number;
}

export type CellKind =
  | 'residential'
  | 'shops'
  | 'warehouse'
  | 'ruins'
  | 'park'
  | 'empty'
  | 'industrial'
  | 'metro'
  | 'cemetery'
  | 'quarantine'
  | 'harbor';

export interface CityCell {
  cx: number;
  cy: number;
  x: number;
  y: number;
  kind: CellKind;
  biome: BiomeId;
  ground: string;
  buildings: Building[];
  /** Industrial walls bridging adjacent lots across roads. */
  connectors: Rect[];
  /** Cemetery crosses: block movement, but projectiles pass through. */
  crosses: Rect[];
  /** Quarantine barbed wire: blocks zombies, hurts and slows the player. */
  wire: Rect[];
  /** Harbor bridges: narrow dry paths through water. */
  bridges: Rect[];
}

export interface MoveResult {
  x: number;
  y: number;
  blocked: boolean;
}

export type CollisionLayer = 'solid' | 'player' | 'projectile';

const TILE = CITY.tile;
const CELL = CITY.cell;
const ROAD = CITY.road;
/** Interior lot size in tiles (cell minus the road strips on two sides). */
const LOT_TILES = (CELL - ROAD * 2) / TILE;
const LOT = LOT_TILES * TILE;
const CELL_TILES = CELL / TILE;

const GROUND: Record<CellKind, string> = {
  residential: '#171915',
  shops: '#1a1915',
  warehouse: '#171a17',
  ruins: '#1a1714',
  park: '#171c16',
  empty: '#151714',
  industrial: '#191814',
  metro: '#11161a',
  cemetery: '#141814',
  quarantine: '#1a1a12',
  harbor: '#10161a',
};

const PALETTES: Record<BuildingKind, readonly string[]> = {
  house: ['#3d312b', '#463a31', '#352c27'],
  apartment: ['#2f353a', '#343a40', '#2a3035'],
  shop: ['#3d3a2b', '#453f2e', '#343225'],
  warehouse: ['#2d3130', '#353936', '#282c2a'],
  ruin: ['#2b2622', '#332d27', '#241f1c'],
  kiosk: ['#3c3527', '#463d2b'],
  courtyard: ['#33312e', '#3a3733'],
  factory: ['#2d302d', '#343834', '#262a27'],
  station: ['#242b33', '#2b323b', '#1f262e'],
  chapel: ['#30322f', '#383a35', '#2a2c29'],
  tent: ['#3b3b2a', '#44442f', '#353624'],
};

const ACCENTS: Record<BuildingKind, string> = {
  house: 'rgba(255, 205, 120, 0.55)',
  apartment: 'rgba(160, 214, 255, 0.45)',
  shop: 'rgba(255, 226, 140, 0.6)',
  warehouse: 'rgba(230, 221, 196, 0.26)',
  ruin: 'rgba(150, 126, 95, 0.28)',
  kiosk: 'rgba(242, 160, 84, 0.55)',
  courtyard: 'rgba(200, 196, 180, 0.3)',
  factory: 'rgba(242, 138, 70, 0.5)',
  station: 'rgba(170, 196, 210, 0.45)',
  chapel: 'rgba(230, 221, 196, 0.32)',
  tent: 'rgba(230, 220, 150, 0.35)',
};

type RectGroup = TileRect[];

function tile(x: number, y: number, w: number, h: number): TileRect {
  return { x, y, w, h };
}

function residentialPattern(rng: Random): RectGroup[] {
  switch (rng.int(0, 6)) {
    case 0:
      // L-shaped house with a small annex.
      return [[tile(2, 2, 5, 4), tile(2, 6, 2, 3)]];
    case 1:
      // Two houses separated by an alley.
      return [[tile(1, 2, 4, 4)], [tile(7, 2, 4, 5)]];
    case 2:
      // Courtyard block: four wings around a central square.
      return [
        [tile(1, 1, 4, 3)],
        [tile(7, 1, 4, 3)],
        [tile(1, 8, 4, 3)],
        [tile(7, 8, 4, 3)],
      ];
    case 3:
      // Classic house with a porch.
      return [[tile(3, 3, 6, 5), tile(4, 8, 2, 1)]];
    case 4:
      // Duplex: two narrow buildings sharing a wall.
      return [[tile(2, 1, 3, 7)], [tile(6, 1, 3, 7)]];
    case 5:
      // T-shaped apartment.
      return [[tile(2, 2, 8, 3), tile(4, 5, 4, 5)]];
    default:
      // Staggered houses leave a diagonal alley.
      return [[tile(1, 1, 4, 5)], [tile(7, 6, 4, 5)]];
  }
}

function shopPattern(rng: Random): RectGroup[] {
  switch (rng.int(0, 4)) {
    case 0:
      // Strip mall.
      return [[tile(1, 4, 3, 4)], [tile(4, 4, 3, 4)], [tile(7, 4, 4, 4)]];
    case 1:
      return [[tile(2, 3, 7, 4)], [tile(1, 8, 2, 2)]];
    case 2:
      // L-shaped mall.
      return [[tile(2, 2, 8, 3), tile(2, 5, 3, 5)]];
    default:
      return [[tile(1, 1, 5, 4)], [tile(7, 7, 4, 4)]];
  }
}

function warehousePattern(rng: Random): RectGroup[] {
  switch (rng.int(0, 4)) {
    case 0:
      return [[tile(1, 2, 10, 6)]];
    case 1:
      return [[tile(1, 2, 5, 7)], [tile(6, 5, 5, 5)]];
    case 2:
      // L-shaped loading dock.
      return [[tile(2, 2, 8, 4), tile(2, 6, 3, 4)]];
    default:
      // U-shaped depot around a yard.
      return [[tile(1, 1, 3, 8)], [tile(8, 1, 3, 8)], [tile(1, 8, 10, 2)]];
  }
}

function ruinPattern(rng: Random): RectGroup[] {
  if (rng.chance(0.5)) {
    // Collapsed U.
    return [[tile(2, 2, 2, 7)], [tile(2, 8, 7, 1)], [tile(8, 2, 2, 4)]];
  }
  // Scattered rubble footprints.
  return [[tile(2, 2, 3, 3)], [tile(6, 6, 4, 3)], [tile(1, 8, 2, 2)]];
}

function parkPattern(rng: Random): RectGroup[] {
  if (!rng.chance(0.55)) return [];
  return [[tile(4, 3, 2, 2)]];
}

function emptyPattern(rng: Random): RectGroup[] {
  return rng.chance(0.25) ? [[tile(5, 5, 2, 2)]] : [];
}

function industrialPattern(rng: Random): RectGroup[] {
  // Denser than the city centre: three or four blocks per lot with narrow
  // alleys between them, so the district reads as a maze.
  switch (rng.int(0, 4)) {
    case 0:
      return [
        [tile(1, 1, 10, 3)],
        [tile(1, 5, 4, 6)],
        [tile(6, 6, 5, 5)],
      ];
    case 1:
      return [
        [tile(1, 1, 4, 9)],
        [tile(6, 1, 5, 3)],
        [tile(6, 5, 2, 6)],
        [tile(9, 7, 2, 4)],
      ];
    case 2:
      return [
        [tile(2, 1, 8, 2)],
        [tile(1, 4, 3, 7)],
        [tile(5, 4, 6, 2)],
        [tile(5, 7, 3, 4)],
      ];
    default:
      return [
        [tile(1, 2, 3, 8)],
        [tile(5, 1, 6, 3)],
        [tile(5, 5, 6, 2)],
        [tile(8, 8, 3, 3)],
      ];
  }
}

function metroPattern(rng: Random): RectGroup[] {
  switch (rng.int(0, 3)) {
    case 0:
      // Two platforms with a track cut between them.
      return [[tile(1, 1, 10, 3)], [tile(1, 8, 10, 3)]];
    case 1:
      // Service rooms along one wall.
      return [[tile(2, 1, 8, 2)], [tile(8, 5, 3, 5)]];
    default:
      // Central station hall.
      return [[tile(3, 2, 6, 7)]];
  }
}

function cemeteryPattern(rng: Random): RectGroup[] {
  // Churches are common enough that their grace aura is a reliable landmark.
  if (!rng.chance(0.45)) return [];
  return rng.chance(0.5)
    ? [[tile(4, 2, 4, 5)]]
    : [[tile(2, 2, 3, 3)], [tile(7, 6, 3, 3)]];
}

function harborPattern(rng: Random): RectGroup[] {
  // Warehouses sit on the corners; the central cross stays free for bridges.
  switch (rng.int(0, 3)) {
    case 0:
      return [
        [tile(1, 1, 3, 2)],
        [tile(8, 1, 3, 2)],
        [tile(1, 8, 3, 2)],
        [tile(8, 8, 3, 2)],
      ];
    case 1:
      return [
        [tile(1, 2, 3, 3)],
        [tile(8, 2, 3, 3)],
        [tile(1, 8, 3, 2)],
        [tile(8, 8, 3, 2)],
      ];
    default:
      return [
        [tile(1, 1, 4, 4)],
        [tile(8, 8, 3, 4)],
      ];
  }
}

function quarantinePattern(rng: Random): RectGroup[] {
  // The quarantine zone contains only small colliding tents. No ordinary
  // houses, warehouses or containers.
  const templates: RectGroup[][] = [
    [
      [tile(1, 1, 2, 2)],
      [tile(5, 1, 2, 2)],
      [tile(9, 1, 2, 2)],
      [tile(2, 5, 2, 2)],
      [tile(6, 5, 2, 2)],
      [tile(9, 6, 2, 2)],
      [tile(4, 9, 2, 2)],
    ],
    [
      [tile(1, 2, 2, 2)],
      [tile(4, 1, 2, 2)],
      [tile(8, 2, 2, 2)],
      [tile(1, 6, 2, 2)],
      [tile(5, 6, 2, 2)],
      [tile(9, 6, 2, 2)],
      [tile(3, 9, 2, 2)],
      [tile(7, 9, 2, 2)],
    ],
    [
      [tile(2, 1, 2, 2)],
      [tile(6, 2, 2, 2)],
      [tile(9, 4, 2, 2)],
      [tile(2, 5, 2, 2)],
      [tile(5, 5, 2, 2)],
      [tile(2, 9, 2, 2)],
      [tile(7, 8, 2, 2)],
    ],
  ];
  return templates[rng.int(0, templates.length)] ?? templates[0];
}

function pickCellKind(rng: Random, biome: BiomeId): CellKind {
  const roll = rng.next();

  switch (biome) {
    case 'industrial':
      if (roll < 0.22) return 'industrial';
      if (roll < 0.68) return 'warehouse';
      if (roll < 0.84) return 'ruins';
      return 'empty';
    case 'metro':
      if (roll < 0.55) return 'metro';
      if (roll < 0.72) return 'ruins';
      if (roll < 0.84) return 'warehouse';
      return 'empty';
    case 'cemetery':
      if (roll < 0.55) return 'cemetery';
      if (roll < 0.78) return 'park';
      if (roll < 0.9) return 'ruins';
      return 'empty';
    case 'quarantine':
      // Every quarantine lot is a tent camp; ordinary buildings are banned.
      return 'quarantine';
    case 'harbor':
      return 'harbor';
    case 'center':
      break;
  }

  if (roll < 0.4) return 'residential';
  if (roll < 0.57) return 'shops';
  if (roll < 0.69) return 'warehouse';
  if (roll < 0.79) return 'ruins';
  if (roll < 0.92) return 'park';
  return 'empty';
}

function patternFor(kind: CellKind, rng: Random): RectGroup[] {
  switch (kind) {
    case 'residential':
      return residentialPattern(rng);
    case 'shops':
      return shopPattern(rng);
    case 'warehouse':
      return warehousePattern(rng);
    case 'ruins':
      return ruinPattern(rng);
    case 'park':
      return parkPattern(rng);
    case 'empty':
      return emptyPattern(rng);
    case 'industrial':
      return industrialPattern(rng);
    case 'metro':
      return metroPattern(rng);
    case 'cemetery':
      return cemeteryPattern(rng);
    case 'quarantine':
      return quarantinePattern(rng);
    case 'harbor':
      return harborPattern(rng);
  }
}

function buildingKindFor(
  cell: CellKind,
  group: RectGroup,
  groupCount: number,
): BuildingKind {
  if (cell === 'shops') return group[0].w <= 2 && group[0].h <= 2 ? 'kiosk' : 'shop';
  if (cell === 'warehouse') return 'warehouse';
  if (cell === 'ruins') return 'ruin';
  if (cell === 'park' || cell === 'empty') return 'kiosk';
  if (cell === 'industrial') return 'factory';
  if (cell === 'metro') return 'station';
  if (cell === 'cemetery') return 'chapel';
  if (cell === 'quarantine') return 'tent';
  if (cell === 'harbor') return 'warehouse';
  if (groupCount >= 3) return 'courtyard';
  if (groupCount === 2) return 'apartment';
  return 'house';
}

function groundFor(biome: BiomeId, kind: CellKind): string {
  return biome === 'center' ? GROUND[kind] : BIOMES[biome].ground;
}

function pointInRect(x: number, y: number, rect: Rect): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.w &&
    y >= rect.y &&
    y <= rect.y + rect.h
  );
}

function rectsOverlap(a: Rect, b: Rect, margin = 0): boolean {
  return (
    a.x < b.x + b.w + margin &&
    a.x + a.w > b.x - margin &&
    a.y < b.y + b.h + margin &&
    a.y + a.h > b.y - margin
  );
}

function circleRectOverlap(
  x: number,
  y: number,
  radius: number,
  rect: Rect,
): boolean {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

function isClearOfBuildings(rect: Rect, buildings: Building[], margin = 8): boolean {
  for (const building of buildings) {
    for (const buildingRect of building.rects) {
      if (rectsOverlap(rect, buildingRect, margin)) return false;
    }
  }
  return true;
}

/**
 * Industrial lots sometimes grow a wall/bridge across the road to the next
 * industrial lot. Only right/bottom sides are generated, which avoids duplicate
 * walls at shared edges.
 */
function makeIndustrialConnectors(
  cellX: number,
  cellY: number,
  biome: BiomeId,
  rng: Random,
): Rect[] {
  if (biome !== 'industrial') return [];
  const connectors: Rect[] = [];
  const lotX = cellX + ROAD;
  const lotY = cellY + ROAD;
  const lotEndX = lotX + LOT;
  const lotEndY = lotY + LOT;

  // The neighbouring cell's lot starts one cell + one road away.
  const rightBiome = biomeAt(cellX + CELL * 1.5, cellY + CELL / 2);
  const bottomBiome = biomeAt(cellX + CELL / 2, cellY + CELL * 1.5);

  if (rightBiome === 'industrial' && rng.chance(0.58)) {
    const y = lotY + 24 + rng.range(0, Math.max(1, LOT - 72));
    connectors.push({
      x: lotEndX - 10,
      y,
      w: CELL - LOT + 20,
      h: 24 + rng.range(0, 12),
    });
  }

  if (bottomBiome === 'industrial' && rng.chance(0.58)) {
    const x = lotX + 24 + rng.range(0, Math.max(1, LOT - 72));
    connectors.push({
      x,
      y: lotEndY - 10,
      w: 24 + rng.range(0, 12),
      h: CELL - LOT + 20,
    });
  }

  return connectors;
}

/** Cemetery crosses are solid for actors but transparent to projectiles. */
function makeCemeteryCrosses(
  cellX: number,
  cellY: number,
  biome: BiomeId,
  buildings: Building[],
  rng: Random,
): Rect[] {
  if (biome !== 'cemetery') return [];

  const lotX = cellX + ROAD;
  const lotY = cellY + ROAD;
  const crosses: Rect[] = [];
  const target = 10 + rng.int(0, 9);

  for (let attempt = 0; attempt < target * 8 && crosses.length < target; attempt += 1) {
    const width = 10;
    const height = 20;
    const rect: Rect = {
      x: lotX + 20 + rng.range(0, Math.max(1, LOT - 40)),
      y: lotY + 20 + rng.range(0, Math.max(1, LOT - 40)),
      w: width,
      h: height,
    };

    if (!isClearOfBuildings(rect, buildings, 10)) continue;
    if (
      crosses.some(
        (other) =>
          Math.hypot(
            other.x - rect.x,
            other.y - rect.y,
          ) < 42,
      )
    ) {
      continue;
    }
    crosses.push(rect);
  }

  return crosses;
}

/**
 * Quarantine wire runs around the lot edges. Most sides have exactly one gap;
 * some sides are fully sealed.
 */
/** A narrow cross of bridges through an otherwise flooded harbor cell. */
function makeHarborBridges(
  cellX: number,
  cellY: number,
  biome: BiomeId,
): Rect[] {
  if (biome !== 'harbor') return [];
  const bridge = TILE * 2;
  const centerX = cellX + CELL / 2;
  const centerY = cellY + CELL / 2;
  return [
    {
      x: centerX - bridge / 2,
      y: cellY,
      w: bridge,
      h: CELL,
    },
    {
      x: cellX,
      y: centerY - bridge / 2,
      w: CELL,
      h: bridge,
    },
  ];
}

function makeQuarantineWire(
  cellX: number,
  cellY: number,
  biome: BiomeId,
  buildings: Building[],
  rng: Random,
): Rect[] {
  if (biome !== 'quarantine') return [];

  const lotX = cellX + ROAD;
  const lotY = cellY + ROAD;
  const lotEndX = lotX + LOT;
  const lotEndY = lotY + LOT;
  const thickness = 7;
  const gapSize = 92;
  const wire: Rect[] = [];

  const addHorizontal = (y: number, start: number, end: number): void => {
    if (end - start < 12) return;
    const rect: Rect = { x: start, y, w: end - start, h: thickness };
    if (isClearOfBuildings(rect, buildings, 4)) wire.push(rect);
  };
  const addVertical = (x: number, start: number, end: number): void => {
    if (end - start < 12) return;
    const rect: Rect = { x, y: start, w: thickness, h: end - start };
    if (isClearOfBuildings(rect, buildings, 4)) wire.push(rect);
  };

  const buildSide = (
    start: number,
    end: number,
    place: (from: number, to: number) => void,
    gapRectFor: (gapStart: number) => Rect,
  ): void => {
    if (end - start <= gapSize + 24 || rng.chance(0.2)) {
      // Every non-gapped side is sealed from end to end.
      place(start, end);
      return;
    }

    // Try a few positions so a tent does not stand directly in the opening.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const gapStart = start + rng.range(18, end - start - gapSize - 18);
      if (!isClearOfBuildings(gapRectFor(gapStart), buildings, 4)) continue;
      place(start, gapStart);
      place(gapStart + gapSize, end);
      return;
    }

    place(start, end);
  };

  buildSide(
    lotX + 8,
    lotEndX - 8,
    (from, to) => addHorizontal(lotY + 3, from, to),
    (gapStart) => ({
      x: gapStart,
      y: lotY + 3,
      w: gapSize,
      h: 44,
    }),
  );
  buildSide(
    lotX + 8,
    lotEndX - 8,
    (from, to) => addHorizontal(lotEndY - thickness - 3, from, to),
    (gapStart) => ({
      x: gapStart,
      y: lotEndY - 47,
      w: gapSize,
      h: 44,
    }),
  );
  buildSide(
    lotY + 8,
    lotEndY - 8,
    (from, to) => addVertical(lotX + 3, from, to),
    (gapStart) => ({
      x: lotX + 3,
      y: gapStart,
      w: 44,
      h: gapSize,
    }),
  );
  buildSide(
    lotY + 8,
    lotEndY - 8,
    (from, to) => addVertical(lotEndX - thickness - 3, from, to),
    (gapStart) => ({
      x: lotEndX - 47,
      y: gapStart,
      w: 44,
      h: gapSize,
    }),
  );

  return wire;
}

function hashCell(seed: number, cx: number, cy: number): number {
  let hash = seed ^ Math.imul(cx, 0x9e3779b1) ^ Math.imul(cy, 0x85ebca6b);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function makeBuilding(
  cellX: number,
  cellY: number,
  kind: BuildingKind,
  biome: BiomeId,
  group: RectGroup,
  id: number,
  rng: Random,
): Building {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const rect of group) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.w);
    maxY = Math.max(maxY, rect.y + rect.h);
  }

  const worldX = cellX + ROAD + minX * TILE;
  const worldY = cellY + ROAD + minY * TILE;
  const width = (maxX - minX) * TILE;
  const height = (maxY - minY) * TILE;

  const rects: Rect[] = group.map((rect) => ({
    x: cellX + ROAD + rect.x * TILE,
    y: cellY + ROAD + rect.y * TILE,
    w: rect.w * TILE,
    h: rect.h * TILE,
  }));

  const tiles: TileRect[] = group.map((rect) => ({
    x: rect.x - minX,
    y: rect.y - minY,
    w: rect.w,
    h: rect.h,
  }));

  const palette =
    biome === 'center' ? PALETTES[kind] : BIOMES[biome].roofs;
  return {
    id,
    kind,
    x: worldX,
    y: worldY,
    w: width,
    h: height,
    rects,
    tiles,
    roof: palette[rng.int(0, palette.length)] ?? palette[0],
    accent: ACCENTS[kind],
    seed: rng.int(0, 0x7fffffff),
  };
}

/**
 * Procedural city. Cells are generated lazily and deterministically from the
 * run seed; each cell owns a road strip on its top/left edge, so road widths
 * stay constant where cells meet.
 */
export class City {
  private readonly cells = new Map<number, CityCell>();
  private readonly moveResult: MoveResult = { x: 0, y: 0, blocked: false };

  constructor(private readonly seed: number) {}

  ensureAround(x: number, y: number, radius: number = CITY.ensureRadius): void {
    const minCellX = Math.floor((x - radius) / CELL);
    const maxCellX = Math.floor((x + radius) / CELL);
    const minCellY = Math.floor((y - radius) / CELL);
    const maxCellY = Math.floor((y + radius) / CELL);

    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        this.ensureCell(cx, cy);
      }
    }
  }

  collectVisible(left: number, top: number, right: number, bottom: number, out: CityCell[]): CityCell[] {
    out.length = 0;
    const minCellX = Math.floor(left / CELL);
    const maxCellX = Math.floor(right / CELL);
    const minCellY = Math.floor(top / CELL);
    const maxCellY = Math.floor(bottom / CELL);

    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        const cell = this.cells.get(this.cellKey(cx, cy));
        if (cell) out.push(cell);
      }
    }
    return out;
  }

  /** Fills `out` with buildings whose bounds overlap the query circle. */
  queryBuildingsInto(x: number, y: number, radius: number, out: Building[]): Building[] {
    out.length = 0;
    const minCellX = Math.floor((x - radius) / CELL);
    const maxCellX = Math.floor((x + radius) / CELL);
    const minCellY = Math.floor((y - radius) / CELL);
    const maxCellY = Math.floor((y + radius) / CELL);

    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        const cell = this.cells.get(this.cellKey(cx, cy));
        if (!cell) continue;
        for (const building of cell.buildings) {
          if (
            x + radius < building.x ||
            x - radius > building.x + building.w ||
            y + radius < building.y ||
            y - radius > building.y + building.h
          ) {
            continue;
          }
          out.push(building);
        }
      }
    }
    return out;
  }

  /**
   * Circle-vs-obstacle test.
   * - `solid`: buildings, industrial connectors, crosses and quarantine wire.
   * - `player`: everything except barbed wire, which the player can push through.
   * - `projectile`: walls only; crosses and wire are transparent to shots.
   */
  overlaps(
    x: number,
    y: number,
    radius: number,
    layer: CollisionLayer = 'solid',
  ): boolean {
    const includeCrosses = layer !== 'projectile';
    const includeWire = layer === 'solid';
    // Industrial connectors can extend into the neighbouring cell, so scan
    // one extra ring around the query.
    const minCellX = Math.floor((x - radius) / CELL) - 1;
    const maxCellX = Math.floor((x + radius) / CELL) + 1;
    const minCellY = Math.floor((y - radius) / CELL) - 1;
    const maxCellY = Math.floor((y + radius) / CELL) + 1;

    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        const cell = this.cells.get(this.cellKey(cx, cy));
        if (!cell) continue;

        for (const building of cell.buildings) {
          for (const rect of building.rects) {
            if (circleRectOverlap(x, y, radius, rect)) return true;
          }
        }
        for (const rect of cell.connectors) {
          if (circleRectOverlap(x, y, radius, rect)) return true;
        }
        if (includeCrosses) {
          for (const rect of cell.crosses) {
            if (circleRectOverlap(x, y, radius, rect)) return true;
          }
        }
        if (includeWire) {
          for (const rect of cell.wire) {
            if (circleRectOverlap(x, y, radius, rect)) return true;
          }
        }
      }
    }
    return false;
  }

  /** True when the player is standing in quarantine barbed wire. */
  overlapsWire(x: number, y: number, radius: number): boolean {
    const minCellX = Math.floor((x - radius) / CELL);
    const maxCellX = Math.floor((x + radius) / CELL);
    const minCellY = Math.floor((y - radius) / CELL);
    const maxCellY = Math.floor((y + radius) / CELL);

    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        const cell = this.cells.get(this.cellKey(cx, cy));
        if (!cell) continue;
        for (const rect of cell.wire) {
          if (circleRectOverlap(x, y, radius, rect)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Axis-separated movement gives free wall sliding: if the X step collides we
   * still try Y, which lets the player and zombies strafe along building walls.
   * The returned object is reused, so callers must copy the values immediately.
   */
  moveCircle(
    x: number,
    y: number,
    dx: number,
    dy: number,
    radius: number,
    layer: CollisionLayer = 'solid',
  ): MoveResult {
    const result = this.moveResult;
    result.x = x;
    result.y = y;
    result.blocked = false;

    if (dx !== 0) {
      const nextX = x + dx;
      if (this.overlaps(nextX, y, radius, layer)) {
        result.blocked = true;
      } else {
        result.x = nextX;
      }
    }

    if (dy !== 0) {
      const nextY = y + dy;
      if (this.overlaps(result.x, nextY, radius, layer)) {
        result.blocked = true;
      } else {
        result.y = nextY;
      }
    }

    return result;
  }

  private ensureCell(cx: number, cy: number): CityCell {
    const key = this.cellKey(cx, cy);
    const existing = this.cells.get(key);
    if (existing) return existing;

    const cell = this.generateCell(cx, cy);
    this.cells.set(key, cell);
    return cell;
  }

  private generateCell(cx: number, cy: number): CityCell {
    const x = cx * CELL;
    const y = cy * CELL;
    const rng = new Random(hashCell(this.seed, cx, cy));
    const biome = biomeAt(x + CELL / 2, y + CELL / 2);
    const kind = pickCellKind(rng, biome);
    const groups = patternFor(kind, rng);
    const buildings: Building[] = [];

    groups.forEach((group, index) => {
      const buildingKind = buildingKindFor(kind, group, groups.length);
      buildings.push(makeBuilding(x, y, buildingKind, biome, group, index, rng));
    });

    return {
      cx,
      cy,
      x,
      y,
      kind,
      biome,
      ground: groundFor(biome, kind),
      buildings,
      connectors: makeIndustrialConnectors(x, y, biome, rng),
      crosses: makeCemeteryCrosses(x, y, biome, buildings, rng),
      wire: makeQuarantineWire(x, y, biome, buildings, rng),
      bridges: makeHarborBridges(x, y, biome),
    };
  }

  /** Harbor water is passable but slows actors; bridges are dry. */
  isWater(x: number, y: number): boolean {
    const cell = this.cells.get(
      this.cellKey(Math.floor(x / CELL), Math.floor(y / CELL)),
    );
    if (!cell || cell.biome !== 'harbor') return false;
    for (const bridge of cell.bridges) {
      if (pointInRect(x, y, bridge)) return false;
    }
    return true;
  }

  biomeAt(x: number, y: number): BiomeId {
    return biomeAt(x, y);
  }

  private cellKey(cx: number, cy: number): number {
    return ((cx + 32768) << 16) | (cy + 32768);
  }
}

export const CITY_LAYOUT = {
  tile: TILE,
  cell: CELL,
  cellTiles: CELL_TILES,
  road: ROAD,
  lotTiles: LOT_TILES,
  lotSize: LOT_TILES * TILE,
} as const;
