import type { Random } from '@/core/math/Random';
import {
  GOLD_BONUS,
  type UpgradeContext,
  type UpgradeDef,
  type UpgradeOffer,
} from './upgrades';
import {
  TASKS,
  TASK_COST_MEDALS,
  type TaskDef,
} from './tasks';

const MEDAL_UPGRADE: UpgradeDef = {
  id: 'bonus:medal',
  name: 'Медаль',
  description: '+1 медаль. Пять медалей открывают задание.',
  kind: 'medal',
  weight: 1,
  maxLevel: Number.POSITIVE_INFINITY,
  getLevel: () => 0,
  available: () => true,
  apply: (ctx) => {
    ctx.run.medals += 1;
    ctx.run.medalsEarned += 1;
  },
};

function taskUpgrade(task: TaskDef): UpgradeDef {
  return {
    id: `task:${task.id}`,
    name: task.name,
    description: task.description,
    kind: 'task',
    weight: 1,
    maxLevel: Number.POSITIVE_INFINITY,
    getLevel: () => 0,
    available: () => true,
    // Starting a task is handled by Simulation because it needs TaskDirector.
    apply: () => {},
  };
}

/**
 * Endgame level-up cards: coins, a medal, and a task. The task card is locked
 * when another task is active or the player has fewer than five medals.
 */
export function rollEndgameOffers(
  ctx: UpgradeContext,
  rng: Random,
  activeTaskId: string | null,
  completedTaskIds: ReadonlySet<string>,
): UpgradeOffer[] {
  const unfinished = TASKS.filter((task) => !completedTaskIds.has(task.id));
  const pool = unfinished.length > 0 ? unfinished : TASKS;
  const task = rng.pick(pool);
  const taskDef = taskUpgrade(task);
  const taskDisabled = activeTaskId !== null || ctx.run.medals < TASK_COST_MEDALS;

  return [
    {
      def: GOLD_BONUS,
      currentLevel: 0,
      nextLevel: 1,
    },
    {
      def: MEDAL_UPGRADE,
      currentLevel: 0,
      nextLevel: 1,
    },
    {
      def: taskDef,
      currentLevel: 0,
      nextLevel: 1,
      taskId: task.id,
      taskBiomes: task.biomes,
      costMedals: TASK_COST_MEDALS,
      disabled: taskDisabled,
      lockText:
        activeTaskId !== null
          ? 'Сначала заверши текущее задание'
          : `Нужно ${TASK_COST_MEDALS} медалей`,
    },
  ];
}
