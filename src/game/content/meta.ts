import type { Entity, World } from '@/core/ecs/World';
import { Comp, type Health } from '@/game/components';
import type { RunState } from '@/game/RunState';

export interface MetaContext {
  run: RunState;
  world: World;
  player: Entity;
}

export interface MetaUpgradeDef {
  id: string;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  /** Exponential price growth per purchased level. */
  costGrowth: number;
  apply(ctx: MetaContext, level: number): void;
}

/**
 * Prices grow exponentially, not linearly: one strong run must not unlock the
 * whole workshop. Values are rounded to 10 gold for readability.
 */
export function metaCost(def: MetaUpgradeDef, currentLevel: number): number {
  return Math.round((def.baseCost * Math.pow(def.costGrowth, currentLevel)) / 10) * 10;
}

export const META_UPGRADES: readonly MetaUpgradeDef[] = [
  {
    id: 'damage',
    name: 'Арсенал',
    description: '+6% урона всего оружия за уровень.',
    maxLevel: 8,
    baseCost: 160,
    costGrowth: 1.75,
    apply: (ctx, level) => {
      ctx.run.stats.damageMul += 0.06 * level;
    },
  },
  {
    id: 'vitality',
    name: 'Бронежилет',
    description:
      '+12 к максимуму HP и −15% урона от вражеских снарядов за уровень.',
    maxLevel: 5,
    baseCost: 180,
    costGrowth: 1.7,
    apply: (ctx, level) => {
      const health = ctx.world.get<Health>(ctx.player, Comp.Health);
      if (!health) return;
      health.maxHp += 12 * level;
      health.hp = health.maxHp;
      ctx.run.stats.projectileResist = Math.min(
        0.75,
        ctx.run.stats.projectileResist + 0.15 * level,
      );
    },
  },
  {
    id: 'speed',
    name: 'Кроссовки',
    description: '+3% к скорости передвижения за уровень.',
    maxLevel: 7,
    baseCost: 140,
    costGrowth: 1.75,
    apply: (ctx, level) => {
      ctx.run.stats.speedMul += 0.03 * level;
    },
  },
  {
    id: 'cooldown',
    name: 'Механик',
    description: '−3% времени перезарядки за уровень.',
    maxLevel: 7,
    baseCost: 200,
    costGrowth: 1.8,
    apply: (ctx, level) => {
      ctx.run.stats.cooldownMul *= Math.pow(0.97, level);
    },
  },
  {
    id: 'magnet',
    name: 'Магнит-модуль',
    description: '+10% к радиусу сбора опыта за уровень.',
    maxLevel: 6,
    baseCost: 130,
    costGrowth: 1.8,
    apply: (ctx, level) => {
      ctx.run.stats.magnetMul += 0.1 * level;
    },
  },
  {
    id: 'growth',
    name: 'Знания',
    description: '+6% получаемого опыта за уровень.',
    maxLevel: 8,
    baseCost: 220,
    costGrowth: 1.8,
    apply: (ctx, level) => {
      ctx.run.stats.xpMul += 0.06 * level;
    },
  },
  {
    id: 'armor',
    name: 'Броня',
    description: '−1 получаемого урона от контакта за уровень.',
    maxLevel: 5,
    baseCost: 320,
    costGrowth: 2,
    apply: (ctx, level) => {
      ctx.run.stats.armor += level;
    },
  },
  {
    id: 'regen',
    name: 'Аптечка',
    description: '+0.2 HP в секунду за уровень.',
    maxLevel: 6,
    baseCost: 240,
    costGrowth: 1.9,
    apply: (ctx, level) => {
      ctx.run.stats.regen += 0.2 * level;
    },
  },
];

export const META_BY_ID = new Map(META_UPGRADES.map((upgrade) => [upgrade.id, upgrade]));

export function metaLevel(levels: Readonly<Record<string, number>>, id: string): number {
  const def = META_BY_ID.get(id);
  if (!def) return 0;
  const raw = levels[id] ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(def.maxLevel, Math.floor(raw)));
}

/** Applies every purchased meta level to a fresh run. */
export function applyMeta(
  ctx: MetaContext,
  levels: Readonly<Record<string, number>>,
): void {
  for (const def of META_UPGRADES) {
    const level = metaLevel(levels, def.id);
    if (level > 0) def.apply(ctx, level);
  }
}
