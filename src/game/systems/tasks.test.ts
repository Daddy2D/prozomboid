import { describe, expect, it } from 'vitest';
import type { SimContext } from '@/game/context';
import { Comp, type Health, type Transform } from '@/game/components';
import { BIOMES } from '@/game/city/biomes';
import { TASK_BY_ID } from '@/game/content/tasks';
import { UPGRADES } from '@/game/content/upgrades';
import { Simulation } from '@/game/Simulation';
import { zoneSystem } from './zones';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

function invincibleSimulation(): Simulation {
  const simulation = new Simulation();
  simulation.start(3);
  const health = simulation.world.get<Health>(
    simulation.run.player,
    Comp.Health,
  );
  if (health) {
    health.hp = 1_000_000;
    health.maxHp = 1_000_000;
  }
  return simulation;
}

describe('endgame tasks', () => {
  it('unlocks automatically when every weapon and passive is maxed', () => {
    const simulation = invincibleSimulation();
    const run = simulation.run;

    for (const def of UPGRADES.filter((upgrade) => upgrade.kind === 'weapon')) {
      const weaponId = def.id.replace('weapon:', '');
      while (run.weaponLevel(weaponId) < def.maxLevel) {
        run.addWeaponLevel(weaponId);
      }
    }
    for (const def of UPGRADES.filter((upgrade) => upgrade.kind === 'passive')) {
      run.passiveLevels.set(def.id.replace('passive:', ''), def.maxLevel);
    }

    run.pendingLevelUps = 1;
    simulation.update(1 / 60, 0, 0, 900);

    expect(run.endgameUnlocked).toBe(true);
    expect(simulation.phase).toBe('levelup');
    expect(
      simulation.pendingOffers.some((offer) => offer.def.kind === 'task'),
    ).toBe(true);
  });

  it('does not count progress outside the task biome', () => {
    const simulation = invincibleSimulation();
    const ctx = contextOf(simulation);
    expect(simulation.taskDirector.startTask(ctx, 'purge')).toBe(true);

    simulation.run.kills += 100;
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.taskHud.active?.progress).toBe(0);

    const industrial = BIOMES.industrial;
    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!playerTransform) throw new Error('missing player transform');
    playerTransform.x = industrial.centerX;
    playerTransform.y = industrial.centerY;
    playerTransform.px = playerTransform.x;
    playerTransform.py = playerTransform.y;

    simulation.run.kills += 100;
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.taskHud.active?.progress).toBe(100);
  });

  it('offers coins, medals and a task after unlocking, then pays a reward', () => {
    const simulation = invincibleSimulation();
    const ctx = contextOf(simulation);

    simulation.run.endgameUnlocked = true;
    simulation.run.medals = 5;
    simulation.run.pendingLevelUps = 1;
    simulation.update(1 / 60, 0, 0, 900);

    expect(simulation.phase).toBe('levelup');
    expect(simulation.pendingOffers).toHaveLength(3);
    expect(simulation.pendingOffers.some((offer) => offer.def.kind === 'medal')).toBe(true);
    expect(simulation.pendingOffers.some((offer) => offer.def.kind === 'bonus')).toBe(true);

    const taskOffer = simulation.pendingOffers.find(
      (offer) => offer.def.kind === 'task',
    );
    expect(taskOffer).toBeDefined();
    expect(taskOffer?.disabled).toBe(false);
    if (!taskOffer || !taskOffer.taskId) return;

    const task = TASK_BY_ID.get(taskOffer.taskId);
    expect(task).toBeDefined();
    if (!task) return;

    simulation.chooseUpgrade(taskOffer.def.id);
    expect(simulation.run.medals).toBe(0);
    expect(simulation.taskDirector.activeTaskId).toBe(task.id);
    expect(simulation.phase).toBe('running');

    const biome = BIOMES[task.biomes[0]];
    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!playerTransform) throw new Error('missing player transform');
    playerTransform.x = biome.centerX;
    playerTransform.y = biome.centerY;
    playerTransform.px = playerTransform.x;
    playerTransform.py = playerTransform.y;

    switch (task.metric) {
      case 'kills':
        simulation.run.kills += task.target;
        break;
      case 'xp':
        simulation.run.totalXp += task.target;
        break;
      case 'time':
        simulation.run.time += task.target;
        break;
      case 'bosses':
        simulation.run.bossesDefeated += task.target;
        break;
      case 'typeKills':
        if (task.enemyType) {
          simulation.run.killsByType[task.enemyType] =
            (simulation.run.killsByType[task.enemyType] ?? 0) + task.target;
        }
        break;
    }

    simulation.update(1 / 60, 0, 0, 900);

    expect(simulation.phase).toBe('taskReward');
    expect(simulation.run.completedTasks).toBe(1);
    expect(simulation.pendingTaskOffers).toHaveLength(3);
    expect(
      simulation.pendingTaskOffers.some(
        (offer) => offer.def.kind === 'ability',
      ),
    ).toBe(true);

    const reward = simulation.pendingTaskOffers[0];
    simulation.chooseTaskReward(reward.def.id);
    expect(simulation.phase).toBe('running');
    expect(simulation.pendingTaskOffers).toHaveLength(0);
    expect(ctx.run.completedTasks).toBe(1);
  });
});

describe('Druid zones', () => {
  it('slows the player inside and expires with a safe window', () => {
    const simulation = invincibleSimulation();
    const ctx = contextOf(simulation);

    ctx.factory.createZone(0, 0, 100, 6, 0.3, '#9cf07a');
    zoneSystem(ctx, 1 / 60);

    expect(simulation.run.slowFactor).toBeCloseTo(0.3);
    expect(simulation.run.slowUntil).toBeGreaterThan(simulation.run.time);

    for (let tick = 0; tick < 420; tick += 1) {
      simulation.run.time += 1 / 60;
      zoneSystem(ctx, 1 / 60);
    }

    expect(simulation.world.count(Comp.Zone)).toBe(0);
    expect(simulation.run.slowFactor).toBe(1);
  });
});
