export type Entity = number;

/**
 * Minimal ECS world with bitmask component sets.
 *
 * Design notes:
 * - Entity is a plain number (index into component stores).
 * - Components are plain objects; hot components can later be moved to SoA
 *   typed arrays without changing system signatures.
 * - Queries return snapshots, so systems may safely destroy entities while
 *   iterating the result.
 * - Destroyed ids are recycled. For long-lived entity references add a
 *   generation counter (see ARCHITECTURE.md, "Entity lifetime").
 */
export class World {
  private nextId = 1;
  private readonly freeIds: Entity[] = [];
  private readonly entities: Entity[] = [];
  private readonly indices = new Map<Entity, number>();
  private readonly masks = new Map<Entity, number>();
  private readonly stores = new Map<number, unknown[]>();

  get size(): number {
    return this.entities.length;
  }

  create(): Entity {
    const entity = this.freeIds.pop() ?? this.nextId++;
    this.masks.set(entity, 0);
    this.indices.set(entity, this.entities.length);
    this.entities.push(entity);
    return entity;
  }

  /**
   * Removes an entity from all queries while preserving its components so the
   * same id can be reused by an object pool. `unpark` puts it back.
   */
  park(entity: Entity): boolean {
    const index = this.indices.get(entity);
    if (index === undefined || !this.masks.has(entity)) return false;
    this.swapRemove(index);
    this.indices.delete(entity);
    return true;
  }

  unpark(entity: Entity): boolean {
    if (!this.masks.has(entity) || this.indices.has(entity)) return false;
    this.indices.set(entity, this.entities.length);
    this.entities.push(entity);
    return true;
  }

  isParked(entity: Entity): boolean {
    return this.masks.has(entity) && !this.indices.has(entity);
  }

  isActive(entity: Entity): boolean {
    return this.indices.has(entity);
  }

  add<T>(entity: Entity, bit: number, component: T): T {
    let store = this.stores.get(bit);
    if (!store) {
      store = [];
      this.stores.set(bit, store);
    }
    store[entity] = component;
    this.masks.set(entity, (this.masks.get(entity) ?? 0) | bit);
    return component;
  }

  get<T>(entity: Entity, bit: number): T | undefined {
    const mask = this.masks.get(entity);
    if (!mask || (mask & bit) === 0) return undefined;
    return this.stores.get(bit)?.[entity] as T | undefined;
  }

  require<T>(entity: Entity, bit: number): T {
    const component = this.get<T>(entity, bit);
    if (component === undefined) {
      throw new Error(`Entity ${entity} is missing component bit ${bit}`);
    }
    return component;
  }

  has(entity: Entity, bit: number): boolean {
    const mask = this.masks.get(entity);
    return mask !== undefined && (mask & bit) !== 0;
  }

  remove(entity: Entity, bit: number): void {
    const mask = this.masks.get(entity);
    if (mask === undefined) return;
    this.masks.set(entity, mask & ~bit);
    const store = this.stores.get(bit);
    if (store) store[entity] = undefined;
  }

  destroy(entity: Entity): void {
    if (!this.masks.has(entity)) return;

    for (const store of this.stores.values()) {
      store[entity] = undefined;
    }
    this.masks.delete(entity);

    const index = this.indices.get(entity);
    if (index !== undefined) this.swapRemove(index);
    this.indices.delete(entity);
    this.freeIds.push(entity);
  }

  /** Returns a snapshot of entities that have all bits in `mask`. */
  query(mask: number): Entity[] {
    return this.queryInto(mask, []);
  }

  /**
   * Allocation-free variant. Callers pass a reusable scratch array; the array
   * is truncated in place so hot systems do not churn the garbage collector.
   */
  queryInto(mask: number, out: Entity[]): Entity[] {
    out.length = 0;
    for (const entity of this.entities) {
      const entityMask = this.masks.get(entity) ?? 0;
      if ((entityMask & mask) === mask) out.push(entity);
    }
    return out;
  }

  count(mask: number): number {
    let total = 0;
    for (const entity of this.entities) {
      const entityMask = this.masks.get(entity) ?? 0;
      if ((entityMask & mask) === mask) total += 1;
    }
    return total;
  }

  clear(): void {
    this.entities.length = 0;
    this.indices.clear();
    this.masks.clear();
    this.stores.clear();
    this.freeIds.length = 0;
    this.nextId = 1;
  }

  private swapRemove(index: number): void {
    const last = this.entities.pop();
    if (last === undefined || index >= this.entities.length) {
      return;
    }
    this.entities[index] = last;
    this.indices.set(last, index);
  }
}
