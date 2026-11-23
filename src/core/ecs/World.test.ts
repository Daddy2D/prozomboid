import { describe, expect, it } from 'vitest';
import { World } from './World';

const A = 1 << 0;
const B = 1 << 1;

describe('World', () => {
  it('creates, queries and removes entities by component mask', () => {
    const world = new World();
    const first = world.create();
    const second = world.create();

    world.add(first, A, { value: 1 });
    world.add(second, B, { value: 2 });

    expect(world.size).toBe(2);
    expect(world.get<{ value: number }>(first, A)?.value).toBe(1);
    expect(world.query(A)).toEqual([first]);
    expect(world.query(A | B)).toEqual([]);

    world.destroy(first);
    expect(world.size).toBe(1);
    expect(world.query(A)).toEqual([]);
    expect(world.has(first, A)).toBe(false);
  });

  it('recycles entity ids after destruction', () => {
    const world = new World();
    const first = world.create();
    world.destroy(first);
    const second = world.create();
    expect(second).toBe(first);
  });

  it('parks entities while keeping their components for reuse', () => {
    const world = new World();
    const entity = world.create();
    world.add(entity, A, { value: 7 });

    expect(world.park(entity)).toBe(true);
    expect(world.query(A)).toEqual([]);
    expect(world.isActive(entity)).toBe(false);
    expect(world.isParked(entity)).toBe(true);
    expect(world.get<{ value: number }>(entity, A)?.value).toBe(7);

    expect(world.unpark(entity)).toBe(true);
    expect(world.isActive(entity)).toBe(true);
    expect(world.query(A)).toEqual([entity]);
    expect(world.get<{ value: number }>(entity, A)?.value).toBe(7);
  });

  it('clears all state', () => {
    const world = new World();
    const entity = world.create();
    world.add(entity, A, { value: 1 });
    world.clear();

    expect(world.size).toBe(0);
    expect(world.query(A)).toEqual([]);
  });
});
