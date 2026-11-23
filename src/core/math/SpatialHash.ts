import type { Entity } from '@/core/ecs/World';

/**
 * Uniform-grid broadphase for neighbor and radius queries.
 * Cell size should be close to the largest common query radius / 2.
 */
export class SpatialHash {
  private readonly cells = new Map<number, Entity[]>();

  constructor(private readonly cellSize = 96) {}

  clear(): void {
    this.cells.clear();
  }

  insert(entity: Entity, x: number, y: number): void {
    const key = this.key(Math.floor(x / this.cellSize), Math.floor(y / this.cellSize));
    let cell = this.cells.get(key);
    if (!cell) {
      cell = [];
      this.cells.set(key, cell);
    }
    cell.push(entity);
  }

  /**
   * Fills `out` with candidate entities. Results are not deduplicated by
   * distance; callers must do the precise distance check.
   */
  queryInto(x: number, y: number, radius: number, out: Entity[]): Entity[] {
    out.length = 0;
    const minCellX = Math.floor((x - radius) / this.cellSize);
    const maxCellX = Math.floor((x + radius) / this.cellSize);
    const minCellY = Math.floor((y - radius) / this.cellSize);
    const maxCellY = Math.floor((y + radius) / this.cellSize);

    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        const cell = this.cells.get(this.key(cellX, cellY));
        if (!cell) continue;
        for (const entity of cell) out.push(entity);
      }
    }
    return out;
  }

  query(x: number, y: number, radius: number): Entity[] {
    return this.queryInto(x, y, radius, []);
  }

  /**
   * Packs two signed 16-bit cell coordinates into one number. The play area is
   * effectively unbounded but remains valid for roughly +/-2.1M world units
   * with a 96px cell.
   */
  private key(cellX: number, cellY: number): number {
    return ((cellX + 32768) << 16) | (cellY + 32768);
  }
}
