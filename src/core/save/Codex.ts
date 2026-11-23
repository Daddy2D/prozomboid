/**
 * Persistent discovery journal. Weapon levels and enemy kills are stored as
 * maxima/cumulative counts so a run can be merged back without double counting.
 */
export interface CodexData {
  /** Highest weapon level ever reached. */
  weapons: Record<string, number>;
  /** Total confirmed kills per enemy type. */
  enemies: Record<string, number>;
  /** Biome ids visited at least once. */
  biomes: string[];
  /** Boss ids encountered at least once. */
  bosses: string[];
  /** Boss ids defeated at least once. */
  bossesDefeated: string[];
  /** Rare drop ids discovered at least once. */
  rareDrops?: string[];
}

export function createCodex(): CodexData {
  return {
    weapons: {},
    enemies: {},
    biomes: [],
    bosses: [],
    bossesDefeated: [],
    rareDrops: [],
  };
}

function countMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    result[key] = Math.min(999_999_999, Math.floor(raw));
  }
  return result;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) continue;
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

export function normalizeCodex(value: unknown): CodexData {
  const source =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};

  return {
    weapons: countMap(source.weapons),
    enemies: countMap(source.enemies),
    biomes: stringList(source.biomes),
    bosses: stringList(source.bosses),
    bossesDefeated: stringList(source.bossesDefeated),
    rareDrops: stringList(source.rareDrops),
  };
}

export function mergeCodex(base: CodexData, incoming: CodexData): CodexData {
  const weapons = { ...base.weapons };
  for (const [id, level] of Object.entries(incoming.weapons)) {
    weapons[id] = Math.max(weapons[id] ?? 0, level);
  }

  const enemies = { ...base.enemies };
  for (const [id, kills] of Object.entries(incoming.enemies)) {
    enemies[id] = Math.max(enemies[id] ?? 0, kills);
  }

  const union = (a: string[], b: string[]): string[] => {
    const result = [...a];
    for (const item of b) {
      if (!result.includes(item)) result.push(item);
    }
    return result;
  };

  return {
    weapons,
    enemies,
    biomes: union(base.biomes, incoming.biomes),
    bosses: union(base.bosses, incoming.bosses),
    bossesDefeated: union(base.bossesDefeated, incoming.bossesDefeated),
    rareDrops: union(base.rareDrops ?? [], incoming.rareDrops ?? []),
  };
}
