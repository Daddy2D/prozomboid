/**
 * Deterministic PRNG (mulberry32).
 *
 * IMPORTANT: the simulation must use this RNG only. Math.random is allowed
 * for cosmetic render effects, but never for gameplay decisions.
 */
export class Random {
  private state: number;

  constructor(seed = 1) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(minInclusive: number, maxExclusive: number): number {
    return Math.floor(this.range(minInclusive, maxExclusive));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  angle(): number {
    return this.next() * Math.PI * 2;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)] ?? items[0];
  }
}
