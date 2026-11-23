import type { Random } from '@/core/math/Random';
import type {
  UpgradeContext,
  UpgradeDef,
  UpgradeOffer,
} from './upgrades';

function statReward(
  id: string,
  name: string,
  description: string,
  apply: (ctx: UpgradeContext, power: number) => void,
): UpgradeDef {
  return {
    id: `taskReward:${id}`,
    name,
    description,
    kind: 'taskReward',
    weight: 100,
    maxLevel: Number.POSITIVE_INFINITY,
    getLevel: () => 0,
    available: () => true,
    apply: (ctx) => apply(ctx, ctx.run.taskRewardPower),
  };
}

function abilityReward(
  id: string,
  name: string,
  description: string,
  unlock: (ctx: UpgradeContext) => void,
): UpgradeDef {
  return {
    id: `ability:${id}`,
    name,
    description,
    kind: 'ability',
    weight: 160,
    maxLevel: 1,
    getLevel: (run) => (run.abilities.has(id) ? 1 : 0),
    available: (ctx) => !ctx.run.abilities.has(id),
    apply: (ctx) => {
      ctx.run.abilities.add(id);
      ctx.run.abilityTimers[id] = 0;
      unlock(ctx);
    },
  };
}

export const TASK_REWARDS: readonly UpgradeDef[] = [
  statReward('damage', 'Калибровка урона', 'Увеличивает урон всего оружия.', (ctx, power) => {
    ctx.run.stats.damageMul += 0.12 * power;
  }),
  statReward('armor', 'Укреплённые пластины', 'Добавляет броню.', (ctx, power) => {
    ctx.run.stats.armor += Math.max(1, Math.round(power));
  }),
  statReward('speed', 'Лёгкие ботинки', 'Повышает скорость передвижения.', (ctx, power) => {
    ctx.run.stats.speedMul += 0.05 * power;
  }),
  statReward('cooldown', 'Быстрый затвор', 'Сокращает перезарядку оружия.', (ctx, power) => {
    ctx.run.stats.cooldownMul *= Math.pow(0.94, power);
  }),
  statReward('regen', 'Полевая аптечка', 'Ускоряет регенерацию.', (ctx, power) => {
    ctx.run.stats.regen += 0.25 * power;
  }),
  statReward('magnet', 'Сильный магнит', 'Увеличивает радиус сбора опыта.', (ctx, power) => {
    ctx.run.stats.magnetMul += 0.2 * power;
  }),
  abilityReward(
    'thorns',
    'Шипы',
    'Аура: периодически ранит врагов вокруг игрока.',
    () => {},
  ),
  abilityReward(
    'shockwave',
    'Импульс',
    'Периодически выпускает ударную волну вокруг игрока.',
    () => {},
  ),
  abilityReward(
    'revive',
    'Второе дыхание',
    'Один раз автоматически воскрешает с 50% HP.',
    () => {},
  ),
];

function weightedPick(items: readonly UpgradeDef[], rng: Random): UpgradeDef {
  let total = 0;
  for (const item of items) total += item.weight;
  let roll = rng.next() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

/** Offers at least one new ability while any remain, then fills with stats. */
export function rollTaskRewards(
  ctx: UpgradeContext,
  rng: Random,
  count = 3,
): UpgradeOffer[] {
  const available = TASK_REWARDS.filter((reward) => reward.available(ctx));
  const abilities = available.filter((reward) => reward.kind === 'ability');
  const picked: UpgradeDef[] = [];

  if (abilities.length > 0 && count > 0) {
    picked.push(weightedPick(abilities, rng));
  }

  while (picked.length < count && available.length > 0) {
    const pool = available.filter((reward) => !picked.includes(reward));
    if (pool.length === 0) break;
    picked.push(weightedPick(pool, rng));
  }

  return picked.map((def) => ({
    def,
    currentLevel: def.getLevel(ctx.run),
    nextLevel: def.getLevel(ctx.run) + 1,
  }));
}
