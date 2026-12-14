import type { City, CityCell, Building } from '@/game/city/City';
import { tilePatterns } from '@/render/tilePatterns';
import { CITY_LAYOUT } from '@/game/city/City';

const { cell: CELL, road: ROAD, lotSize: LOT, tile: TILE } = CITY_LAYOUT;

const sidewalk = '#262722';
const lotEdge = 'rgba(230, 221, 196, 0.1)';
const seam = 'rgba(255, 255, 255, 0.035)';
const shadow = 'rgba(0, 0, 0, 0.42)';

const cells: CityCell[] = [];

/**
 * Cells are static for the whole run but were repainted every frame. Each
 * cell is now baked once into an offscreen canvas and blitted afterwards.
 * The 16px padding keeps sidewalk, shadows, lamps and connectors that spill
 * past the cell bounds intact.
 */
const CELL_PAD = 16;
const CELL_CACHE_SIZE = CELL + CELL_PAD * 2;
/** Enough for a 4K viewport; older offscreen cells are evicted LRU. */
export const CELL_CACHE_LIMIT = 40;

export function cellIntersectsView(
  cell: CityCell,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  return (
    cell.x < right &&
    cell.x + CELL > left &&
    cell.y < bottom &&
    cell.y + CELL > top
  );
}

interface CachedCell {
  canvas: HTMLCanvasElement;
  detail: boolean;
}

const cellCaches = new WeakMap<City, Map<string, CachedCell>>();

/**
 * Ground layer for the procedural city. Buildings are rectangles on a tile
 * grid, so replacing these fills with atlas sprites later only requires
 * swapping this module.
 */
export function drawCity(
  ctx: CanvasRenderingContext2D,
  city: City,
  left: number,
  top: number,
  right: number,
  bottom: number,
  detail = true,
): void {
  // One-cell padding keeps industrial connectors visible when their source
  // lot is just outside the viewport.
  city.collectVisible(left - CELL, top - CELL, right + CELL, bottom + CELL, cells);

  // Road markings and labels sit between the ground and the props. Drawing
  // them first keeps that ordering now that cells are composited as images.
  drawRoadMarkings(ctx, left, top, right, bottom);
  drawCoordinateLabels(ctx, left, top, right, bottom);
  tilePatterns.overlay(ctx, 'asphalt', left, top, right - left, bottom - top, 0.55);

  // Connectors deliberately bridge into the neighbouring cell, so they are
  // drawn outside the per-cell cache instead of being clipped by its bounds.
  for (const cell of cells) {
    for (const connector of cell.connectors) {
      drawIndustrialConnector(ctx, connector);
    }
  }

  const cache = getCellCache(city);
  for (const cell of cells) {
    // The one-cell query padding exists only for connectors that bridge into
    // view. Painting every padded cell used to exceed the cache and thrash
    // LRU (several full 640px canvases rebaked per frame).
    if (!cellIntersectsView(cell, left, top, right, bottom)) {
      continue;
    }
    const cached = cachedCell(cache, cell, detail);
    if (cached) {
      ctx.drawImage(
        cached,
        cell.x - CELL_PAD,
        cell.y - CELL_PAD,
        CELL_CACHE_SIZE,
        CELL_CACHE_SIZE,
      );
    } else {
      paintCell(ctx, cell, detail);
    }
  }
}

function getCellCache(city: City): Map<string, CachedCell> {
  let cache = cellCaches.get(city);
  if (!cache) {
    cache = new Map();
    cellCaches.set(city, cache);
  }
  return cache;
}

function cachedCell(
  cache: Map<string, CachedCell>,
  cell: CityCell,
  detail: boolean,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const key = `${cell.cx},${cell.cy},${detail ? 1 : 0}`;
  const existing = cache.get(key);
  if (existing) {
    // Refresh LRU position.
    cache.delete(key);
    cache.set(key, existing);
    return existing.canvas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = CELL_CACHE_SIZE;
  canvas.height = CELL_CACHE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;

  context.translate(CELL_PAD - cell.x, CELL_PAD - cell.y);
  paintCell(context, cell, detail);

  if (cache.size >= CELL_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { canvas, detail });
  return canvas;
}

function paintCell(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
  detail: boolean,
): void {
  drawLot(ctx, cell);
  tilePatterns.overlay(
    ctx,
    'pavement',
    cell.x + ROAD,
    cell.y + ROAD,
    LOT,
    LOT,
    0.4,
  );
  if (detail) drawStreetProps(ctx, cell);
  drawBiomeProps(ctx, cell);
  if (cell.kind === 'park') drawPark(ctx, cell);
  else if (cell.kind === 'empty') drawParkingBays(ctx, cell);
  for (const building of cell.buildings) drawBuilding(ctx, building);
}

function cellSeed(cell: CityCell): number {
  return (
    (Math.abs(cell.cx * 73856093) ^ Math.abs(cell.cy * 19349663)) >>> 0
  );
}

function drawStreetProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  if (cell.biome === 'harbor') return;

  const seed = cellSeed(cell);
  const lotX = cell.x + ROAD;
  const lotY = cell.y + ROAD;
  const roadY = cell.y + ROAD / 2;
  const roadX = cell.x + ROAD / 2;

  // Two lamps per lot, placed on the road edges.
  const lampGap = Math.max(1, LOT - 160);
  const lampX = lotX + 80 + ((seed >>> 3) % lampGap);
  ctx.fillStyle = 'rgba(8, 10, 8, 0.82)';
  ctx.fillRect(lampX - 1, roadY - 18, 2, 19);
  ctx.fillStyle = '#d8a544';
  ctx.fillRect(lampX - 4, roadY - 20, 8, 3);
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = '#ffd45e';
  ctx.beginPath();
  ctx.arc(lampX, roadY - 18, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.1;
  ctx.beginPath();
  ctx.arc(lampX, roadY - 18, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const lampY = lotY + 90 + ((seed >>> 9) % Math.max(1, LOT - 180));
  ctx.fillStyle = 'rgba(8, 10, 8, 0.82)';
  ctx.fillRect(roadX - 18, lampY - 1, 19, 2);
  ctx.fillStyle = '#d8a544';
  ctx.fillRect(roadX - 20, lampY - 4, 3, 8);

  // A single wrecked car in roughly every fourth cell.
  if (((seed >>> 5) & 3) === 0) {
    const carX = lotX + 90 + ((seed >>> 11) % Math.max(1, LOT - 220));
    ctx.save();
    ctx.translate(carX, roadY);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(-24, 7, 48, 8);
    ctx.fillStyle = '#3b332d';
    ctx.fillRect(-24, -8, 48, 16);
    ctx.fillStyle = '#2b2621';
    ctx.fillRect(-12, -6, 22, 12);
    ctx.fillStyle = 'rgba(150, 170, 165, 0.22)';
    ctx.fillRect(-10, -5, 8, 9);
    ctx.fillRect(2, -5, 7, 9);
    ctx.fillStyle = '#171913';
    ctx.fillRect(-17, 7, 8, 3);
    ctx.fillRect(9, 7, 8, 3);
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-23, -7, 46, 14);
    ctx.restore();
  }

  // Curb debris: small crates, cans and a dark puddle.
  const debrisX = lotX + 20 + ((seed >>> 13) % Math.max(1, LOT - 60));
  const debrisY = lotY + 18;
  ctx.fillStyle = 'rgba(35, 38, 31, 0.9)';
  ctx.fillRect(debrisX, debrisY, 10, 8);
  ctx.strokeStyle = 'rgba(230, 221, 196, 0.14)';
  ctx.strokeRect(debrisX + 0.5, debrisY + 0.5, 9, 7);
  ctx.fillStyle = 'rgba(120, 140, 118, 0.12)';
  ctx.beginPath();
  ctx.ellipse(
    lotX + LOT * 0.72,
    lotY + LOT * 0.86,
    34,
    11,
    -0.3,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  if (cell.biome === 'quarantine') {
    const barX = lotX + LOT / 2;
    ctx.fillStyle = 'rgba(8, 10, 8, 0.9)';
    ctx.fillRect(barX - 54, roadY - 3, 108, 6);
    for (let index = 0; index < 9; index += 1) {
      ctx.fillStyle = index % 2 === 0 ? '#f26a2e' : 'rgba(230, 221, 196, 0.22)';
      ctx.fillRect(barX - 54 + index * 12, roadY - 3, 8, 6);
    }
    ctx.fillStyle = 'rgba(8, 10, 8, 0.9)';
    ctx.fillRect(barX - 56, roadY - 10, 4, 20);
    ctx.fillRect(barX + 52, roadY - 10, 4, 20);
  }
}

function drawBiomeProps(ctx: CanvasRenderingContext2D, cell: CityCell): void {
  switch (cell.biome) {
    case 'industrial':
      drawIndustrialProps(ctx, cell);
      break;
    case 'metro':
      drawMetroProps(ctx, cell);
      break;
    case 'cemetery':
      drawCemeteryProps(ctx, cell);
      break;
    case 'quarantine':
      drawQuarantineProps(ctx, cell);
      break;
    case 'harbor':
      drawHarborProps(ctx, cell);
      break;
  }
}

function drawHarborProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  const seed = cellSeed(cell);

  // The whole harbor cell is water; roads are replaced by the harbor basin.
  ctx.fillStyle = '#12303f';
  ctx.fillRect(cell.x, cell.y, CELL, CELL);
  ctx.fillStyle = 'rgba(8, 24, 32, 0.38)';
  ctx.fillRect(cell.x, cell.y + CELL - 16, CELL, 16);
  ctx.fillRect(cell.x + CELL - 16, cell.y, 16, CELL);

  // Slow ripples give the water some motion without a texture.
  ctx.strokeStyle = 'rgba(120, 190, 210, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i += 1) {
    const x = cell.x + 24 + ((seed >>> (i * 3)) % (CELL - 64));
    const y = cell.y + 30 + ((seed >>> (i * 5 + 2)) % (CELL - 60));
    const width = 34 + ((seed >>> (i * 7)) % 54);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  }

  // Concrete platforms under the warehouses so they read as piers.
  ctx.fillStyle = '#2a3432';
  ctx.strokeStyle = 'rgba(140, 170, 160, 0.24)';
  ctx.lineWidth = 2;
  for (const building of cell.buildings) {
    ctx.fillRect(building.x - 14, building.y - 14, building.w + 28, building.h + 28);
    ctx.strokeRect(
      building.x - 13,
      building.y - 13,
      building.w + 26,
      building.h + 26,
    );
  }

  // Two narrow plank bridges form a cross through the cell.
  for (const bridge of cell.bridges) {
    ctx.fillStyle = '#4a3d2d';
    ctx.fillRect(bridge.x, bridge.y, bridge.w, bridge.h);
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      bridge.x + 1,
      bridge.y + 1,
      bridge.w - 2,
      bridge.h - 2,
    );

    ctx.strokeStyle = 'rgba(20, 16, 10, 0.5)';
    ctx.lineWidth = 2;
    if (bridge.w < bridge.h) {
      for (let y = bridge.y + 18; y < bridge.y + bridge.h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(bridge.x + 3, y);
        ctx.lineTo(bridge.x + bridge.w - 3, y);
        ctx.stroke();
      }
    } else {
      for (let x = bridge.x + 18; x < bridge.x + bridge.w; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, bridge.y + 3);
        ctx.lineTo(x, bridge.y + bridge.h - 3);
        ctx.stroke();
      }
    }
  }
}

function drawIndustrialProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  const baseX = cell.x + ROAD;
  const baseY = cell.y + ROAD;
  const seed = cellSeed(cell);

  // Oil stains and crates in the open parts of the lot.
  for (let i = 0; i < 4; i += 1) {
    const x = baseX + 40 + ((seed >>> (i * 4)) % (LOT - 80));
    const y = baseY + 40 + ((seed >>> (i * 4 + 2)) % (LOT - 80));
    ctx.fillStyle = 'rgba(10, 8, 5, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, 18 + (seed % 12), 9, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(180, 160, 120, 0.14)';
  ctx.lineWidth = 6;
  for (let i = 1; i < 4; i += 1) {
    const y = baseY + i * (LOT / 4);
    ctx.beginPath();
    ctx.moveTo(baseX, y);
    ctx.lineTo(baseX + LOT, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(95, 78, 55, 0.7)';
  for (let i = 0; i < 5; i += 1) {
    const x = baseX + 24 + ((seed >>> (i * 5)) % (LOT - 64));
    const y = baseY + 24 + ((seed >>> (i * 5 + 3)) % (LOT - 64));
    ctx.fillRect(x, y, 20, 14);
    ctx.strokeStyle = 'rgba(20, 16, 10, 0.5)';
    ctx.strokeRect(x, y, 20, 14);
  }
}

function drawIndustrialConnector(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fillRect(rect.x + 5, rect.y + 6, rect.w, rect.h);
  ctx.fillStyle = '#2b2c27';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = 'rgba(10, 10, 8, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  ctx.strokeStyle = 'rgba(255, 170, 80, 0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 5, rect.y + 5, rect.w - 10, rect.h - 10);
}

function drawMetroProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  const baseX = cell.x + ROAD;
  const baseY = cell.y + ROAD;

  // Twin rails running across the lot and a tiled platform edge.
  ctx.strokeStyle = 'rgba(150, 175, 195, 0.18)';
  ctx.lineWidth = 3;
  for (const offset of [LOT * 0.36, LOT * 0.64]) {
    ctx.beginPath();
    ctx.moveTo(baseX, baseY + offset);
    ctx.lineTo(baseX + LOT, baseY + offset);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(90, 115, 135, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 0; x < LOT; x += 28) {
    ctx.beginPath();
    ctx.moveTo(baseX + x, baseY + LOT * 0.32);
    ctx.lineTo(baseX + x, baseY + LOT * 0.68);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(220, 200, 120, 0.16)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 10]);
  ctx.strokeRect(baseX + 20, baseY + 20, LOT - 40, LOT - 40);
  ctx.setLineDash([]);
}

function drawCemeteryProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  const baseX = cell.x + ROAD;
  const baseY = cell.y + ROAD;

  ctx.strokeStyle = 'rgba(120, 150, 120, 0.08)';
  ctx.lineWidth = 1;
  for (let x = baseX; x <= baseX + LOT; x += LOT / 4) {
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY + LOT);
    ctx.stroke();
  }

  // These are the actual colliding crosses. Shots pass between them, but
  // players and zombies must walk around each one.
  for (const cross of cell.crosses) {
    const cx = cross.x + cross.w / 2;
    ctx.fillStyle = 'rgba(8, 10, 8, 0.55)';
    ctx.fillRect(cross.x + 4, cross.y + 5, cross.w, cross.h);

    ctx.fillStyle = 'rgba(132, 138, 126, 0.7)';
    ctx.fillRect(cx - 2, cross.y, 4, cross.h);
    ctx.fillRect(cx - 5, cross.y + 6, 10, 4);

    ctx.strokeStyle = 'rgba(24, 28, 24, 0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 5, cross.y + 6, 10, 4);
    ctx.beginPath();
    ctx.moveTo(cx - 2, cross.y);
    ctx.lineTo(cx - 2, cross.y + cross.h);
    ctx.stroke();
  }
}

function drawQuarantineProps(
  ctx: CanvasRenderingContext2D,
  cell: CityCell,
): void {
  // Every tent is a real building (small, colliding). Only wire is drawn here.
  for (const segment of cell.wire) {
    const horizontal = segment.w > segment.h;
    const startX = segment.x;
    const startY = segment.y;
    const endX = horizontal ? segment.x + segment.w : segment.x;
    const endY = horizontal ? segment.y : segment.y + segment.h;

    ctx.strokeStyle = 'rgba(118, 112, 92, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, startY + (horizontal ? segment.h / 2 : 0));
    ctx.lineTo(endX, endY + (horizontal ? segment.h / 2 : 0));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(210, 205, 170, 0.38)';
    ctx.lineWidth = 1;
    const length = horizontal ? segment.w : segment.h;
    for (let offset = 6; offset < length; offset += 12) {
      const x = horizontal ? segment.x + offset : segment.x + segment.w / 2;
      const y = horizontal ? segment.y + segment.h / 2 : segment.y + offset;
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 4);
      ctx.lineTo(x + 3, y + 4);
      ctx.moveTo(x + 3, y - 4);
      ctx.lineTo(x - 3, y + 4);
      ctx.stroke();
    }

    // Posts at both ends.
    ctx.fillStyle = 'rgba(130, 124, 102, 0.75)';
    if (horizontal) {
      ctx.fillRect(segment.x, segment.y - 2, 3, segment.h + 6);
      ctx.fillRect(segment.x + segment.w - 3, segment.y - 2, 3, segment.h + 6);
    } else {
      ctx.fillRect(segment.x - 2, segment.y, segment.w + 6, 3);
      ctx.fillRect(segment.x - 2, segment.y + segment.h - 3, segment.w + 6, 3);
    }
  }
}

function drawLot(ctx: CanvasRenderingContext2D, cell: CityCell): void {
  const x = cell.x + ROAD;
  const y = cell.y + ROAD;

  ctx.fillStyle = sidewalk;
  ctx.fillRect(x - 10, y - 10, LOT + 20, LOT + 20);
  tilePatterns.overlay(ctx, 'curb', x - 10, y - 10, LOT + 20, LOT + 20, 0.85);

  ctx.fillStyle = cell.ground;
  ctx.fillRect(x, y, LOT, LOT);
  ctx.strokeStyle = lotEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, LOT - 1, LOT - 1);
}

function drawRoadMarkings(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
  const minCellX = Math.floor(left / CELL) - 1;
  const maxCellX = Math.floor(right / CELL) + 1;
  const minCellY = Math.floor(top / CELL) - 1;
  const maxCellY = Math.floor(bottom / CELL) + 1;

  ctx.save();
  for (let cx = minCellX; cx <= maxCellX; cx += 1) {
    const x = cx * CELL + ROAD / 2;
    tilePatterns.overlay(ctx, 'dashV', x - 16, top - 40, 32, bottom - top + 80, 0.5);
  }

  for (let cy = minCellY; cy <= maxCellY; cy += 1) {
    const y = cy * CELL + ROAD / 2;
    tilePatterns.overlay(ctx, 'dash', left - 40, y - 16, right - left + 80, 32, 0.5);
  }

  // Pedestrian crossings on both roads just past each intersection.
  for (let cx = minCellX; cx <= maxCellX; cx += 1) {
    for (let cy = minCellY; cy <= maxCellY; cy += 1) {
      const ix = cx * CELL;
      const iy = cy * CELL;
      tilePatterns.overlay(
        ctx,
        'crosswalk',
        ix + ROAD + 10,
        iy + 6,
        40,
        ROAD - 12,
        0.45,
      );
      tilePatterns.overlay(
        ctx,
        'crosswalkV',
        ix + 6,
        iy + ROAD + 10,
        ROAD - 12,
        40,
        0.45,
      );

      const hash = ((cx * 73856093) ^ (cy * 19349663)) >>> 0;
      if ((hash & 3) === 0) {
        tilePatterns.overlay(ctx, 'manhole', ix + ROAD + 48, iy + ROAD / 2 - 16, 32, 32, 0.85);
      }
      if ((hash & 7) === 3) {
        tilePatterns.overlay(ctx, 'pothole', ix + ROAD / 2 - 16, iy + ROAD + 48, 32, 32, 0.75);
      }
    }
  }

  ctx.restore();
}

function drawCoordinateLabels(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
  const minCellX = Math.floor(left / CELL) - 1;
  const maxCellX = Math.floor(right / CELL) + 1;
  const minCellY = Math.floor(top / CELL) - 1;
  const maxCellY = Math.floor(bottom / CELL) + 1;

  ctx.save();
  ctx.strokeStyle = 'rgba(170, 195, 175, 0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let cx = minCellX; cx <= maxCellX; cx += 1) {
    const x = cx * CELL;
    ctx.moveTo(x, top - 40);
    ctx.lineTo(x, bottom + 40);
  }
  for (let cy = minCellY; cy <= maxCellY; cy += 1) {
    const y = cy * CELL;
    ctx.moveTo(left - 40, y);
    ctx.lineTo(right + 40, y);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(170, 195, 175, 0.16)';
  ctx.fillStyle = 'rgba(170, 195, 175, 0.2)';
  ctx.font = '10px Consolas, "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let cx = minCellX; cx <= maxCellX; cx += 1) {
    for (let cy = minCellY; cy <= maxCellY; cy += 1) {
      const x = cx * CELL;
      const y = cy * CELL;
      if (x < left - 40 || x > right + 40 || y < top - 40 || y > bottom + 40) {
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x + 5, y);
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x, y + 5);
      ctx.stroke();
      ctx.fillText(`${cx}, ${cy}`, x + 9, y - 9);
    }
  }
  ctx.restore();
}

function drawPark(ctx: CanvasRenderingContext2D, cell: CityCell): void {
  const baseX = cell.x + ROAD;
  const baseY = cell.y + ROAD;
  tilePatterns.overlay(ctx, 'grass', baseX, baseY, LOT, LOT, 0.5);
  const seed = (Math.abs(cell.cx * 73856093) ^ Math.abs(cell.cy * 19349663)) >>> 0;

  for (let i = 0; i < 5; i += 1) {
    const x = baseX + 48 + ((seed >>> (i * 3)) % (LOT - 96));
    const y = baseY + 48 + ((seed >>> (i * 3 + 7)) % (LOT - 96));
    const radius = 14 + ((seed >>> (i * 2)) % 10);
    ctx.fillStyle = 'rgba(40, 48, 30, 0.75)';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(78, 86, 48, 0.5)';
    ctx.beginPath();
    ctx.arc(x - 3, y - 3, radius * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParkingBays(ctx: CanvasRenderingContext2D, cell: CityCell): void {
  const x = cell.x + ROAD + 24;
  const y = cell.y + ROAD + 40;
  ctx.strokeStyle = 'rgba(210, 210, 190, 0.09)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + i * 56, y);
    ctx.lineTo(x + i * 56, y + 96);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 5 * 56, y);
  ctx.stroke();
}

function drawBuilding(ctx: CanvasRenderingContext2D, building: Building): void {
  // Soft drop shadow to separate buildings from the lot.
  ctx.fillStyle = shadow;
  for (const rect of building.rects) {
    ctx.fillRect(rect.x + 7, rect.y + 9, rect.w, rect.h);
  }

  for (const rect of building.rects) {
    ctx.fillStyle = 'rgba(6, 9, 6, 0.85)';
    ctx.fillRect(rect.x - 3, rect.y - 3, rect.w + 6, rect.h + 6);
  }

  for (const rect of building.rects) {
    ctx.fillStyle = building.roof;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    tilePatterns.overlay(ctx, 'roof', rect.x, rect.y, rect.w, rect.h, 0.5);
  }

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(5, 8, 6, 0.72)';
  for (const rect of building.rects) {
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  }

  ctx.strokeStyle = seam;
  ctx.lineWidth = 1;
  for (const rect of building.rects) {
    ctx.beginPath();
    for (let x = rect.x + TILE; x < rect.x + rect.w; x += TILE) {
      ctx.moveTo(x, rect.y + 2);
      ctx.lineTo(x, rect.y + rect.h - 2);
    }
    for (let y = rect.y + TILE; y < rect.y + rect.h; y += TILE) {
      ctx.moveTo(rect.x + 2, y);
      ctx.lineTo(rect.x + rect.w - 2, y);
    }
    ctx.stroke();
  }

  // Facade: a brick band under the roof with lit windows and a door.
  const band = 14;
  for (const rect of building.rects) {
    ctx.fillStyle = 'rgba(38, 32, 25, 0.96)';
    ctx.fillRect(rect.x, rect.y + rect.h, rect.w, band);
    tilePatterns.overlay(ctx, 'brick', rect.x, rect.y + rect.h, rect.w, band, 1);

    ctx.fillStyle = 'rgba(230, 221, 196, 0.1)';
    ctx.fillRect(rect.x, rect.y + rect.h, rect.w, 1);

    for (let x = rect.x + 14; x + 8 < rect.x + rect.w - 10; x += 34) {
      ctx.fillStyle = 'rgba(8, 10, 8, 0.9)';
      ctx.fillRect(x - 1, rect.y + rect.h + 3, 10, 8);
      ctx.fillStyle = building.accent;
      ctx.fillRect(x, rect.y + rect.h + 4, 8, 6);
    }

    const doorX = rect.x + rect.w / 2;
    ctx.fillStyle = 'rgba(90, 80, 64, 0.55)';
    ctx.fillRect(doorX - 9, rect.y + rect.h, 18, band);
    ctx.fillStyle = 'rgba(5, 7, 5, 0.96)';
    ctx.fillRect(doorX - 7, rect.y + rect.h + 2, 14, band - 3);
  }

  drawWindows(ctx, building);
  drawRoofDetails(ctx, building);
}

function drawWindows(ctx: CanvasRenderingContext2D, building: Building): void {
  ctx.fillStyle = building.accent;

  for (const rect of building.rects) {
    const columns = Math.max(1, Math.floor((rect.w - 20) / 46));
    const rows = Math.max(1, Math.floor((rect.h - 20) / 46));

    for (let col = 0; col < columns; col += 1) {
      const x = rect.x + 16 + col * 46;
      const lit = ((building.seed >> (col + 3)) & 3) !== 0;
      if (!lit) continue;
      ctx.fillRect(x, rect.y + 10, 13, 6);
      ctx.fillRect(x, rect.y + rect.h - 17, 13, 6);
    }

    for (let row = 0; row < rows; row += 1) {
      const y = rect.y + 16 + row * 46;
      const lit = ((building.seed >> (row + 9)) & 3) !== 0;
      if (!lit) continue;
      ctx.fillRect(rect.x + 10, y, 6, 13);
      ctx.fillRect(rect.x + rect.w - 17, y, 6, 13);
    }
  }

  // Entrance at the bottom edge of the footprint.
  ctx.fillStyle = 'rgba(8, 12, 9, 0.8)';
  ctx.fillRect(
    building.x + building.w / 2 - 11,
    building.y + building.h - 7,
    22,
    6,
  );
}

function drawRoofDetails(ctx: CanvasRenderingContext2D, building: Building): void {
  const cx = building.x + building.w / 2;
  const cy = building.y + building.h / 2;

  if (building.kind === 'shop') {
    const awningY = building.y + building.h - 15;
    const left = building.x + 12;
    const right = building.x + building.w - 12;
    for (let x = left; x < right; x += 12) {
      ctx.fillStyle =
        Math.floor((x - left) / 12) % 2 === 0
          ? 'rgba(242, 106, 46, 0.45)'
          : 'rgba(230, 221, 196, 0.18)';
      ctx.fillRect(x, awningY, Math.min(12, right - x), 5);
    }
    return;
  }

  if (building.kind === 'apartment') {
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, building.y + 8);
    ctx.lineTo(cx, cy - 8);
    ctx.moveTo(cx - 9, cy - 12);
    ctx.lineTo(cx + 9, cy - 12);
    ctx.stroke();
    ctx.fillStyle = 'rgba(20, 24, 21, 0.75)';
    ctx.fillRect(building.x + 16, building.y + 16, 16, 10);
    ctx.fillRect(building.x + building.w - 32, building.y + 16, 16, 10);
    return;
  }

  if (building.kind === 'house') {
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(building.x + 14, building.y + building.h - 12);
    ctx.lineTo(building.x + building.w - 14, building.y + building.h - 12);
    ctx.stroke();
    return;
  }

  if (building.kind === 'kiosk') {
    ctx.fillStyle = 'rgba(242, 106, 46, 0.35)';
    ctx.fillRect(building.x + 8, building.y + 8, building.w - 16, 3);
    return;
  }

  if (building.kind === 'factory') {
    ctx.fillStyle = 'rgba(18, 22, 20, 0.8)';
    ctx.fillRect(cx - 52, cy - 12, 30, 24);
    ctx.fillRect(cx + 22, cy - 12, 30, 24);
    ctx.strokeStyle = 'rgba(255, 170, 80, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 52, cy - 12, 30, 24);
    ctx.strokeRect(cx + 22, cy - 12, 30, 24);
    // Chimneys.
    ctx.fillStyle = 'rgba(35, 32, 28, 0.9)';
    ctx.fillRect(building.x + 18, building.y + 14, 10, 10);
    ctx.fillRect(building.x + building.w - 28, building.y + 14, 10, 10);
    return;
  }

  if (building.kind === 'station') {
    ctx.strokeStyle = 'rgba(150, 210, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(building.x + 14, cy - 3, building.w - 28, 6);
    ctx.fillStyle = 'rgba(150, 210, 255, 0.12)';
    ctx.fillRect(building.x + 20, cy - 1, building.w - 40, 2);
    return;
  }

  if (building.kind === 'chapel') {
    ctx.strokeStyle = 'rgba(210, 230, 200, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 18);
    ctx.lineTo(cx, cy + 14);
    ctx.moveTo(cx - 10, cy - 6);
    ctx.lineTo(cx + 10, cy - 6);
    ctx.stroke();
    return;
  }

  if (building.kind === 'tent') {
    ctx.strokeStyle = 'rgba(230, 220, 150, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(building.x + 10, cy);
    ctx.lineTo(cx, building.y + 10);
    ctx.lineTo(building.x + building.w - 10, cy);
    ctx.stroke();
    return;
  }

  if (building.kind === 'warehouse') {
    ctx.fillStyle = 'rgba(20, 26, 22, 0.75)';
    ctx.fillRect(cx - 34, cy - 12, 24, 24);
    ctx.fillRect(cx + 12, cy - 12, 24, 24);
    ctx.strokeStyle = 'rgba(150, 180, 160, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 34, cy - 12, 24, 24);
    ctx.strokeRect(cx + 12, cy - 12, 24, 24);
    return;
  }

  if (building.kind === 'ruin') {
    ctx.fillStyle = 'rgba(8, 8, 7, 0.55)';
    for (let i = 0; i < 3; i += 1) {
      const x = building.x + 24 + ((building.seed >> (i * 5)) % Math.max(1, building.w - 48));
      const y = building.y + 24 + ((building.seed >> (i * 5 + 3)) % Math.max(1, building.h - 48));
      ctx.fillRect(x, y, 18, 14);
    }
    return;
  }

  if (building.kind === 'courtyard') {
    ctx.fillStyle = 'rgba(16, 20, 16, 0.7)';
    ctx.fillRect(cx - 9, cy - 9, 18, 18);
    ctx.strokeStyle = 'rgba(230, 210, 170, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 9, cy - 9, 18, 18);
  }
}
