export type BiomeId =
  | 'center'
  | 'industrial'
  | 'metro'
  | 'cemetery'
  | 'quarantine'
  | 'harbor';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  centerX: number;
  centerY: number;
  ground: string;
  /** Roof colours used by every building in this biome. */
  roofs: readonly string[];
}

/**
 * Five large Voronoi districts around the starting point. Bosses are tied to
 * a biome and spawn near its centre instead of near the player.
 */
export const BIOMES: Record<BiomeId, BiomeDef> = {
  center: {
    id: 'center',
    name: 'Центр города',
    centerX: 0,
    centerY: 0,
    ground: '#161814',
    roofs: ['#3d312b', '#463a31', '#352c27'],
  },
  industrial: {
    id: 'industrial',
    name: 'Промзона',
    centerX: -1400,
    centerY: -1400,
    ground: '#191815',
    roofs: ['#3a2f28', '#4a3a2e', '#2f3330', '#5a4636'],
  },
  metro: {
    id: 'metro',
    name: 'Метро',
    centerX: 1400,
    centerY: -1400,
    ground: '#12161a',
    roofs: ['#232a33', '#2f3a45', '#1e2630'],
  },
  cemetery: {
    id: 'cemetery',
    name: 'Кладбище',
    centerX: -1400,
    centerY: 1400,
    ground: '#141814',
    roofs: ['#2a2f27', '#3a4036', '#242822'],
  },
  quarantine: {
    id: 'quarantine',
    name: 'Карантинная зона',
    centerX: 1400,
    centerY: 1400,
    ground: '#191a12',
    roofs: ['#3a3a22', '#47472a', '#333420'],
  },
  harbor: {
    id: 'harbor',
    name: 'Порт',
    centerX: -2800,
    centerY: 0,
    ground: '#10161a',
    roofs: ['#203038', '#2b4048', '#1b2a30'],
  },
};

export const BIOME_LIST = Object.values(BIOMES);

export function biomeAt(x: number, y: number): BiomeId {
  let best: BiomeId = 'center';
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const biome of BIOME_LIST) {
    const dx = x - biome.centerX;
    const dy = y - biome.centerY;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = biome.id;
    }
  }
  return best;
}

export function biomeName(id: BiomeId): string {
  return BIOMES[id].name;
}
