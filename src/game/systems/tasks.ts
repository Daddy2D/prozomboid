import type { BiomeId } from '@/game/city/biomes';
import type { RunState } from '@/game/RunState';
import type { SimContext } from '@/game/context';
import { TASK_BY_ID, type TaskDef } from '@/game/content/tasks';

interface ActiveTask {
  def: TaskDef;
  progress: number;
  lastKills: number;
  lastXp: number;
  lastTime: number;
  lastBosses: number;
  lastTypeKills: number;
}

export interface TaskHudState {
  unlocked: boolean;
  medals: number;
  completed: number;
  active: {
    id: string;
    name: string;
    description: string;
    biomes: BiomeId[];
    progress: number;
    target: number;
  } | null;
}

/**
 * Run-scoped task tracker. Tasks are purchased with medals in the endgame
 * level-up pool and grant a reward choice when their counter reaches target.
 */
export class TaskDirector {
  private activeTask: ActiveTask | null = null;
  private readonly completed = new Set<string>();

  get activeTaskId(): string | null {
    return this.activeTask?.def.id ?? null;
  }

  get completedTaskIds(): ReadonlySet<string> {
    return this.completed;
  }

  reset(): void {
    this.activeTask = null;
    this.completed.clear();
  }

  startTask(ctx: SimContext, taskId: string): boolean {
    if (this.activeTask) return false;
    const def = TASK_BY_ID.get(taskId);
    if (!def) return false;

    this.activeTask = {
      def,
      progress: 0,
      lastKills: ctx.run.kills,
      lastXp: ctx.run.totalXp,
      lastTime: ctx.run.time,
      lastBosses: ctx.run.bossesDefeated,
      lastTypeKills: def.enemyType
        ? ctx.run.killsByType[def.enemyType] ?? 0
        : 0,
    };
    return true;
  }

  /**
   * Accumulates only actions performed inside the task's biomes. Counters are
   * refreshed every tick, so kills/XP earned elsewhere are never credited later.
   */
  update(ctx: SimContext): TaskDef | null {
    const active = this.activeTask;
    if (!active) return null;

    const { run } = ctx;
    const typeKills = active.def.enemyType
      ? run.killsByType[active.def.enemyType] ?? 0
      : 0;
    const inBiome = active.def.biomes.includes(run.biome);

    if (inBiome) {
      switch (active.def.metric) {
        case 'kills':
          active.progress += Math.max(0, run.kills - active.lastKills);
          break;
        case 'xp':
          active.progress += Math.max(0, run.totalXp - active.lastXp);
          break;
        case 'time':
          active.progress += Math.max(0, run.time - active.lastTime);
          break;
        case 'bosses':
          active.progress += Math.max(
            0,
            run.bossesDefeated - active.lastBosses,
          );
          break;
        case 'typeKills':
          active.progress += Math.max(0, typeKills - active.lastTypeKills);
          break;
      }
    }

    active.lastKills = run.kills;
    active.lastXp = run.totalXp;
    active.lastTime = run.time;
    active.lastBosses = run.bossesDefeated;
    active.lastTypeKills = typeKills;

    if (active.progress < active.def.target) return null;

    this.activeTask = null;
    this.completed.add(active.def.id);
    run.completedTasks += 1;
    run.taskRewardPower = 1 + (active.def.tier - 1) * 0.35;
    return active.def;
  }

  hud(run: RunState): TaskHudState {
    const active = this.activeTask;
    if (!active) {
      return {
        unlocked: run.endgameUnlocked,
        medals: run.medals,
        completed: run.completedTasks,
        active: null,
      };
    }

    return {
      unlocked: run.endgameUnlocked,
      medals: run.medals,
      completed: run.completedTasks,
      active: {
        id: active.def.id,
        name: active.def.name,
        description: active.def.description,
        biomes: active.def.biomes,
        progress: Math.floor(active.progress),
        target: active.def.target,
      },
    };
  }
}
