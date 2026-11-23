import { describe, expect, it } from 'vitest';
import { SpatialHash } from './SpatialHash';

describe('SpatialHash', () => {
  it('returns only candidates near the query point', () => {
    const hash = new SpatialHash(64);
    hash.insert(1, 10, 10);
    hash.insert(2, 1000, 1000);
    hash.insert(3, 40, 40);

    const near = hash.query(0, 0, 80);
    expect(near).toContain(1);
    expect(near).toContain(3);
    expect(near).not.toContain(2);

    const far = hash.query(1000, 1000, 10);
    expect(far).toEqual([2]);
  });

  it('clears cells', () => {
    const hash = new SpatialHash(64);
    hash.insert(1, 0, 0);
    hash.clear();
    expect(hash.query(0, 0, 100)).toEqual([]);
  });
});
