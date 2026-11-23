import { describe, expect, it } from 'vitest';
import { World } from '@/core/ecs/World';
import { EntityPool } from './pools';

const A = 1 << 0;

describe('EntityPool', () => {
  it('reuses parked entities and their components', () => {
    const world = new World();
    const pool = new EntityPool(world);

    const first = pool.acquire();
    world.add(first, A, { value: 3 });

    pool.release(first);
    expect(world.isParked(first)).toBe(true);
    expect(world.query(A)).toEqual([]);
    expect(pool.parkedCount).toBe(1);

    const second = pool.acquire();
    expect(second).toBe(first);
    expect(world.isActive(second)).toBe(true);
    expect(world.query(A)).toEqual([second]);
    expect(world.get<{ value: number }>(second, A)?.value).toBe(3);
  });

  it('ignores a double release of the same entity', () => {
    const world = new World();
    const pool = new EntityPool(world);
    const entity = pool.acquire();

    pool.release(entity);
    pool.release(entity);
    expect(pool.parkedCount).toBe(1);
  });
});
