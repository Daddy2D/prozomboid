import type { BiomeId } from '@/game/city/biomes';
import { Comp, type Health } from '@/game/components';
import type { MetaContext } from './meta';

export type BossMechanic =
  | 'charger'
  | 'pyromancer'
  | 'druid'
  | 'colossus'
  | 'reaper'
  | 'admiral'
  | 'champion';

export interface BossReward {
  gold: number;
  text: string;
  apply(ctx: MetaContext): void;
}

export interface BossDef {
  id: string;
  name: string;
  title: string;
  mechanic: BossMechanic;
  /** The boss spawns near this biome's centre. */
  biome: BiomeId;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  xp: number;
  color: string;
  accent: string;
  detectRadius: number;
  armor?: number;
  enrageAt: number;

  /** Мясник: рывок с телеграфом. */
  chargeCooldown?: number;
  chargeWindup?: number;
  chargeDuration?: number;
  chargeSpeed?: number;
  shockwaveRadius?: number;
  shockwaveDamage?: number;

  /** Пиромант / Жнец: снаряды и телепорт. */
  volleyCooldown?: number;
  volleyCount?: number;
  volleySpread?: number;
  projectileSpeed?: number;
  projectileDamage?: number;
  blinkCooldown?: number;
  blinkDistance?: number;

  /** Друид: замедляющие растения и отступление. */
  zoneCooldown?: number;
  zoneTtl?: number;
  zoneRadius?: number;
  zoneSlow?: number;
  zoneCount?: number;
  retreatRange?: number;
  retreatSpeed?: number;

  /** Колосс: удар по площади. */
  stompCooldown?: number;
  stompWindup?: number;
  stompRadius?: number;
  stompDamage?: number;

  /** Жнец: отмеченная зона. */
  markCooldown?: number;
  markWindup?: number;
  markRadius?: number;
  markDamage?: number;

  /** Адмирал: широкая волна и миномётный обстрел. */
  waveCooldown?: number;
  waveWindup?: number;
  waveRadius?: number;
  waveDamage?: number;
  waveKnockback?: number;
  mortarCooldown?: number;
  mortarWindup?: number;
  mortarRadius?: number;
  mortarDamage?: number;
  mortarSpeed?: number;

  reward: BossReward;
}

function heal(ctx: MetaContext, amount: number): void {
  const health = ctx.world.get<Health>(ctx.player, Comp.Health);
  if (!health) return;
  health.maxHp += amount;
  health.hp = health.maxHp;
}

export const BOSSES: readonly BossDef[] = [
  {
    id: 'butcher',
    name: 'Мясник',
    title: 'Кровавый разгон',
    mechanic: 'charger',
    biome: 'industrial',
    hp: 1400,
    speed: 74,
    damage: 30,
    radius: 36,
    xp: 100,
    color: '#963b32',
    accent: '#e06a4a',
    detectRadius: 470,
    armor: 3,
    enrageAt: 0.55,
    chargeCooldown: 5.5,
    chargeWindup: 1,
    chargeDuration: 0.6,
    chargeSpeed: 680,
    shockwaveRadius: 190,
    shockwaveDamage: 32,
    reward: {
      gold: 120,
      text: 'Трофей Мясника: +30% урона всем оружием.',
      apply: (ctx) => {
        ctx.run.stats.damageMul += 0.3;
      },
    },
  },
  {
    id: 'pyromancer',
    name: 'Пиромант',
    title: 'Пепельный залп',
    mechanic: 'pyromancer',
    biome: 'center',
    hp: 1250,
    speed: 58,
    damage: 20,
    radius: 30,
    xp: 110,
    color: '#a86432',
    accent: '#e0a24a',
    detectRadius: 510,
    armor: 2,
    enrageAt: 0.55,
    volleyCooldown: 2.8,
    volleyCount: 5,
    volleySpread: 0.95,
    projectileSpeed: 265,
    projectileDamage: 10,
    blinkCooldown: 7,
    blinkDistance: 500,
    reward: {
      gold: 130,
      text: 'Пепельный ритм: +15% урона и −15% перезарядки.',
      apply: (ctx) => {
        ctx.run.stats.damageMul += 0.15;
        ctx.run.stats.cooldownMul *= 0.85;
      },
    },
  },
  {
    id: 'druid',
    name: 'Друид',
    title: 'Цепкие корни',
    mechanic: 'druid',
    biome: 'cemetery',
    hp: 1600,
    speed: 64,
    damage: 22,
    radius: 34,
    xp: 120,
    color: '#4f7050',
    accent: '#a9c98a',
    detectRadius: 540,
    armor: 3,
    enrageAt: 0.55,
    zoneCooldown: 7.5,
    zoneTtl: 6,
    zoneRadius: 155,
    zoneSlow: 0.3,
    zoneCount: 3,
    retreatRange: 430,
    retreatSpeed: 185,
    reward: {
      gold: 150,
      text: 'Дар Друида: +60 HP, полное лечение и +0.4 HP/с.',
      apply: (ctx) => {
        heal(ctx, 60);
        ctx.run.stats.regen += 0.4;
      },
    },
  },
  {
    id: 'colossus',
    name: 'Колосс',
    title: 'Сотрясение земли',
    mechanic: 'colossus',
    biome: 'metro',
    hp: 2600,
    speed: 32,
    damage: 36,
    radius: 48,
    xp: 150,
    color: '#66707d',
    accent: '#b8c6d8',
    detectRadius: 450,
    armor: 10,
    enrageAt: 0.55,
    stompCooldown: 3.8,
    stompWindup: 0.9,
    stompRadius: 300,
    stompDamage: 60,
    reward: {
      gold: 170,
      text: 'Стойкость Колосса: +3 брони и +30 к максимуму HP.',
      apply: (ctx) => {
        ctx.run.stats.armor += 3;
        heal(ctx, 30);
      },
    },
  },
  {
    id: 'reaper',
    name: 'Жнец',
    title: 'Последний удар',
    mechanic: 'reaper',
    biome: 'quarantine',
    hp: 1500,
    speed: 90,
    damage: 26,
    radius: 30,
    xp: 130,
    color: '#6d4d8f',
    accent: '#b79ac9',
    detectRadius: 550,
    armor: 2,
    enrageAt: 0.5,
    markCooldown: 4.5,
    markWindup: 1.1,
    markRadius: 130,
    markDamage: 42,
    blinkCooldown: 8,
    blinkDistance: 360,
    reward: {
      gold: 190,
      text: 'Метка Жнеца: +1 снаряд, +10% скорости и −10% перезарядки.',
      apply: (ctx) => {
        ctx.run.stats.amountBonus += 1;
        ctx.run.stats.speedMul += 0.1;
        ctx.run.stats.cooldownMul *= 0.9;
      },
    },
  },
  {
    id: 'admiral',
    name: 'Адмирал',
    title: 'Девятый вал',
    mechanic: 'admiral',
    biome: 'harbor',
    hp: 1600,
    speed: 66,
    damage: 28,
    radius: 34,
    xp: 120,
    color: '#4f7078',
    accent: '#8fb7c0',
    detectRadius: 520,
    armor: 2,
    enrageAt: 0.5,
    waveCooldown: 9,
    waveWindup: 1.1,
    waveRadius: 430,
    waveDamage: 18,
    waveKnockback: 1120,
    mortarCooldown: 4.5,
    mortarWindup: 0.9,
    mortarRadius: 135,
    mortarDamage: 34,
    mortarSpeed: 340,
    reward: {
      gold: 180,
      text: 'Адмиральский приказ: +15% урона и +1 броня.',
      apply: (ctx) => {
        ctx.run.stats.damageMul += 0.15;
        ctx.run.stats.armor += 1;
      },
    },
  },
];

/** Final boss: combines every regular boss mechanic. */
export const CHAMPION: BossDef = {
  id: 'champion',
  name: 'Чемпион',
  title: 'Последний бой',
  mechanic: 'champion',
  biome: 'center',
  hp: 6000,
  speed: 78,
  damage: 42,
  radius: 54,
  xp: 300,
  color: '#9a7c32',
  accent: '#d8b56a',
  detectRadius: 650,
  armor: 12,
  enrageAt: 0.5,
  chargeCooldown: 2.8,
  chargeWindup: 0.9,
  chargeDuration: 0.5,
  chargeSpeed: 720,
  shockwaveRadius: 220,
  shockwaveDamage: 55,
  volleyCooldown: 2.8,
  volleyCount: 7,
  volleySpread: 1.2,
  projectileSpeed: 300,
  projectileDamage: 18,
  zoneCooldown: 2.8,
  zoneTtl: 6,
  zoneRadius: 170,
  zoneSlow: 0.3,
  zoneCount: 4,
  stompCooldown: 2.8,
  stompWindup: 0.8,
  stompRadius: 320,
  stompDamage: 70,
  markCooldown: 2.8,
  markWindup: 1,
  markRadius: 150,
  markDamage: 60,
  blinkCooldown: 2.8,
  blinkDistance: 500,
  retreatRange: 0,
  retreatSpeed: 0,
  reward: {
    gold: 500,
    text: 'Чемпион повержен. Уровень пройден!',
    apply: () => {},
  },
};

export const BOSS_BY_ID = new Map(
  [...BOSSES, CHAMPION].map((boss) => [boss.id, boss]),
);

export const BOSS_INTERVAL = 300;
