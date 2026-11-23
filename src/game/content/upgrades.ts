import { WEAPON_SLOTS } from '@/app/config';
import type { World } from '@/core/ecs/World';
import type { Random } from '@/core/math/Random';
import type { BiomeId } from '@/game/city/biomes';
import { Comp, type Health } from '@/game/components';
import type { RunState } from '@/game/RunState';
import { WEAPON_BY_ID } from './weapons';
import { EVOLUTIONS, type EvolutionDef } from './evolutions';

export interface UpgradeContext {
  run: RunState;
  world: World;
  player: number;
}

export type UpgradeKind =
  | 'weapon'
  | 'passive'
  | 'evolution'
  | 'bonus'
  | 'medal'
  | 'task'
  | 'taskReward'
  | 'ability';

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  kind: UpgradeKind;
  weight: number;
  maxLevel: number;
  getLevel(run: RunState): number;
  available(ctx: UpgradeContext): boolean;
  apply(ctx: UpgradeContext): void;
}

export interface UpgradeOffer {
  def: UpgradeDef;
  currentLevel: number;
  nextLevel: number;
  /** Endgame task cards cost medals. */
  costMedals?: number;
  disabled?: boolean;
  lockText?: string;
  taskId?: string;
  /** Set on task cards so the UI can show the required biome(s). */
  taskBiomes?: BiomeId[];
}

function weaponUpgrade(defId: string): UpgradeDef {
  const weapon = WEAPON_BY_ID.get(defId);
  if (!weapon) throw new Error(`Unknown weapon: ${defId}`);

  return {
    id: `weapon:${defId}`,
    name: weapon.name,
    description: weapon.description,
    kind: 'weapon',
    weight:
      defId === 'pistol'
        ? 82
        : defId === 'grenade' || defId === 'rocket'
          ? 125
          : 100,
    maxLevel: weapon.maxLevel,
    getLevel: (run) => run.weaponLevel(defId),
    available: (ctx) => {
      const level = ctx.run.weaponLevel(defId);
      return (
        level < weapon.maxLevel &&
        (level > 0 || ctx.run.weapons.length < WEAPON_SLOTS)
      );
    },
    apply: (ctx) => ctx.run.addWeaponLevel(defId),
  };
}

function evolutionUpgrade(evolution: EvolutionDef): UpgradeDef {
  const base = WEAPON_BY_ID.get(evolution.baseWeaponId);
  if (!base) {
    throw new Error(`Unknown evolution base weapon: ${evolution.baseWeaponId}`);
  }

  return {
    id: `evolution:${evolution.id}`,
    name: evolution.weapon.name,
    description: evolution.description,
    kind: 'evolution',
    weight: 260,
    maxLevel: 1,
    getLevel: (run) => run.weaponLevel(evolution.weapon.id),
    available: (ctx) => {
      const run = ctx.run;
      return (
        run.weaponLevel(evolution.weapon.id) === 0 &&
        run.weaponLevel(evolution.baseWeaponId) >= base.maxLevel &&
        (run.passiveLevels.get(evolution.passiveId) ?? 0) >=
          evolution.passiveLevel
      );
    },
    apply: (ctx) => {
      const index = ctx.run.weapons.findIndex(
        (weapon) => weapon.defId === evolution.baseWeaponId,
      );
      if (index < 0) return;
      ctx.run.weapons[index] = {
        defId: evolution.weapon.id,
        level: 1,
        timer: 0,
        spin: 0,
      };
      ctx.run.discoverWeapon(evolution.weapon.id, 1);
    },
  };
}

function passive(
  id: string,
  name: string,
  description: string,
  weight: number,
  maxLevel: number,
  apply: (ctx: UpgradeContext, level: number) => void,
): UpgradeDef {
  return {
    id: `passive:${id}`,
    name,
    description,
    kind: 'passive',
    weight,
    maxLevel,
    getLevel: (run) => run.passiveLevels.get(id) ?? 0,
    available: (ctx) => (ctx.run.passiveLevels.get(id) ?? 0) < maxLevel,
    apply: (ctx) => {
      const level = (ctx.run.passiveLevels.get(id) ?? 0) + 1;
      ctx.run.passiveLevels.set(id, level);
      apply(ctx, level);
    },
  };
}

const might = passive('might', 'Сила', '+10% урона всего оружия.', 100, 5, (ctx) => {
  ctx.run.stats.damageMul += 0.1;
});

const haste = passive('haste', 'Скорострельность', '−8% времени перезарядки.', 100, 5, (ctx) => {
  ctx.run.stats.cooldownMul *= 0.92;
});

const vitality = passive('vitality', 'Живучесть', '+20 к максимуму HP и лечение на 20.', 82, 5, (ctx) => {
  const health = ctx.world.get<Health>(ctx.player, Comp.Health);
  if (!health) return;
  health.maxHp += 20;
  health.hp = Math.min(health.maxHp, health.hp + 20);
});

const magnet = passive('magnet', 'Магнит', '+25% к радиусу сбора опыта.', 58, 5, (ctx) => {
  ctx.run.stats.magnetMul += 0.25;
});

const armor = passive('armor', 'Броня', '−1 получаемого урона от контакта.', 66, 5, (ctx) => {
  ctx.run.stats.armor += 1;
});

const growth = passive('growth', 'Рост', '+10% получаемого опыта.', 72, 5, (ctx) => {
  ctx.run.stats.xpMul += 0.1;
});

const regen = passive('regen', 'Регенерация', '+0.35 HP в секунду.', 62, 5, (ctx) => {
  ctx.run.stats.regen += 0.35;
});

const backfire = passive(
  'backfire',
  'Ответный выстрел',
  '+10% шанс выстрелить в противоположную сторону случайным оружием из арсенала.',
  60,
  5,
  (ctx) => {
    ctx.run.stats.backfireChance = Math.min(
      0.5,
      ctx.run.stats.backfireChance + 0.1,
    );
  },
);

const speed = passive('speed', 'Скорость', '+8% к скорости передвижения.', 72, 5, (ctx) => {
  ctx.run.stats.speedMul += 0.08;
});

const amount = passive('amount', 'Мультивыстрел', '+1 снаряд для всего оружия.', 38, 2, (ctx) => {
  ctx.run.stats.amountBonus += 1;
});

export const GOLD_BONUS: UpgradeDef = {
  id: 'bonus:gold',
  name: 'Монеты',
  description: '+25 золота за текущий забег.',
  kind: 'bonus',
  weight: 24,
  maxLevel: Number.POSITIVE_INFINITY,
  getLevel: () => 0,
  available: (ctx) => ctx.run.mode !== 'light',
  apply: (ctx) => {
    ctx.run.bonusGold += 25;
  },
};

export const UPGRADES: readonly UpgradeDef[] = [
  weaponUpgrade('pistol'),
  weaponUpgrade('shotgun'),
  weaponUpgrade('rifle'),
  weaponUpgrade('smg'),
  weaponUpgrade('laser'),
  weaponUpgrade('grenade'),
  weaponUpgrade('rocket'),
  weaponUpgrade('mortar'),
  weaponUpgrade('crossbow'),
  weaponUpgrade('hammer'),
  weaponUpgrade('flamer'),
  might,
  haste,
  vitality,
  magnet,
  armor,
  growth,
  regen,
  backfire,
  speed,
  amount,
  GOLD_BONUS,
];

export const EVOLUTION_UPGRADES: readonly UpgradeDef[] =
  EVOLUTIONS.map(evolutionUpgrade);

export const UPGRADE_BY_ID = new Map(
  [...UPGRADES, ...EVOLUTION_UPGRADES].map((upgrade) => [upgrade.id, upgrade]),
);

/** Weighted sampling without replacement. */
export function rollOffers(ctx: UpgradeContext, rng: Random, count = 3): UpgradeOffer[] {
  const offers: UpgradeOffer[] = [];

  // An available evolution always gets a card. Base weapon discovery is still
  // guaranteed for the remaining slots.
  const evolutionPool = EVOLUTION_UPGRADES.filter((upgrade) =>
    upgrade.available(ctx),
  );
  if (evolutionPool.length > 0 && count > 0) {
    const def = weightedPick(evolutionPool, rng);
    offers.push({ def, currentLevel: 0, nextLevel: 1 });
  }

  const pool = UPGRADES.filter((upgrade) => upgrade.available(ctx));

  while (offers.length < count && pool.length > 0) {
    let totalWeight = 0;
    for (const upgrade of pool) totalWeight += upgrade.weight;

    let roll = rng.next() * totalWeight;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        index = i;
        break;
      }
    }

    const [def] = pool.splice(index, 1);
    const currentLevel = def.getLevel(ctx.run);
    offers.push({ def, currentLevel, nextLevel: currentLevel + 1 });
  }

  // Discoverability guarantee: while unowned weapons remain, every level-up
  // includes at least one "new weapon" card. Never replace the evolution card.
  const hasNewWeapon = offers.some(
    (offer) => offer.def.kind === 'weapon' && offer.currentLevel === 0,
  );
  const hasWeapon = offers.some((offer) => offer.def.kind === 'weapon');

  if (!hasNewWeapon) {
    const newWeapons = pool.filter(
      (upgrade) => upgrade.kind === 'weapon' && upgrade.getLevel(ctx.run) === 0,
    );
    const fallbackWeapons = hasWeapon
      ? []
      : pool.filter((upgrade) => upgrade.kind === 'weapon');
    const candidates = newWeapons.length > 0 ? newWeapons : fallbackWeapons;

    let replaceIndex = -1;
    for (let i = offers.length - 1; i >= 0; i -= 1) {
      if (offers[i].def.kind !== 'evolution') {
        replaceIndex = i;
        break;
      }
    }

    if (candidates.length > 0 && replaceIndex >= 0) {
      const guaranteed = weightedPick(candidates, rng);
      const currentLevel = guaranteed.getLevel(ctx.run);
      offers[replaceIndex] = {
        def: guaranteed,
        currentLevel,
        nextLevel: currentLevel + 1,
      };
    }
  }

  return offers;
}

function weightedPick<T extends { weight: number }>(
  items: readonly T[],
  rng: Random,
): T {
  let totalWeight = 0;
  for (const item of items) totalWeight += item.weight;

  let roll = rng.next() * totalWeight;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}
