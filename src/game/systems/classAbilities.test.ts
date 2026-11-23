import { describe, expect, it } from 'vitest';
import { Comp, type Transform } from '@/game/components';
import { Simulation } from '@/game/Simulation';
import type { SimContext } from '@/game/context';
import { classAbilityRank } from './classAbilities';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

describe('class abilities', () => {
  it('unlocks ability ranks at levels 5, 10 and 15', () => {
    expect(classAbilityRank(1)).toBe(0);
    expect(classAbilityRank(5)).toBe(1);
    expect(classAbilityRank(10)).toBe(2);
    expect(classAbilityRank(15)).toBe(3);
  });

  it('raises the engineer wall cap at rank 2', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { classId: 'engineer' });
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!transform) throw new Error('missing player');
    simulation.run.level = 10;
    simulation.run.time = 10;

    for (let wall = 0; wall < 3; wall += 1) {
      expect(
        simulation.useClassAbility(transform.x + 100, transform.y),
      ).toBe('pending');
      expect(
        simulation.useClassAbility(transform.x + 200, transform.y),
      ).toBe('cast');
      simulation.run.time += 20;
    }
    expect(simulation.run.classState.walls).toHaveLength(3);
    expect(
      simulation.useClassAbility(transform.x + 300, transform.y),
    ).toBe('failed');
  });

  it('places an engineer wall after two clicks', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { classId: 'engineer' });
    const ctx = contextOf(simulation);
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!transform) throw new Error('missing player');
    simulation.run.time = 10;

    expect(
      simulation.useClassAbility(transform.x + 100, transform.y),
    ).toBe('pending');
    expect(
      simulation.useClassAbility(transform.x + 200, transform.y),
    ).toBe('cast');
    expect(simulation.run.classState.walls).toHaveLength(1);
    expect(simulation.run.classState.cooldownUntil).toBeGreaterThan(10);
    expect(ctx).toBeDefined();
  });

  it('spends operative grenade charges and refills them', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { classId: 'operative' });
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!transform) throw new Error('missing player');
    simulation.run.time = 10;

    for (let index = 0; index < 3; index += 1) {
      expect(
        simulation.useClassAbility(transform.x + 100, transform.y),
      ).toBe('cast');
    }
    expect(simulation.run.classState.charges).toBe(0);
    simulation.run.time = 26;
    simulation.update(1 / 60, 0, 0, 700);
    expect(simulation.run.classState.charges).toBe(3);
  });

  it('casts every zone and support class without errors', () => {
    for (const classId of [
      'medic',
      'chemist',
      'hunter',
      'sniper',
      'psionic',
      'puppeteer',
      'assault',
    ] as const) {
      const simulation = new Simulation();
      simulation.start(1, {}, { classId });
      const transform = simulation.world.get<Transform>(
        simulation.run.player,
        Comp.Transform,
      );
      if (!transform) throw new Error('missing player');
      simulation.run.time = 10;
      expect(
        simulation.useClassAbility(
          transform.x + 100,
          transform.y,
        ),
      ).toBe('cast');

      if (classId === 'puppeteer') {
        expect(simulation.run.classState.decoy).not.toBeNull();
      } else if (classId === 'assault') {
        expect(simulation.run.classState.turrets).toHaveLength(1);
      } else if (classId === 'sniper') {
        expect(simulation.world.count(Comp.Beam)).toBeGreaterThan(0);
      } else if (classId === 'psionic') {
        expect(simulation.run.classState.cooldownUntil).toBeGreaterThan(10);
      } else {
        expect(simulation.world.count(Comp.Zone)).toBeGreaterThan(0);
      }
      simulation.update(1 / 60, 0, 0, 700);
    }
  });

  it('teleports the spy to a free point', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { classId: 'spy' });
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!transform) throw new Error('missing player');
    simulation.run.time = 10;
    const x = transform.x + 200;
    const y = transform.y;
    expect(simulation.useClassAbility(x, y)).toBe('cast');
    expect(transform.x).toBeCloseTo(x);
    expect(transform.y).toBeCloseTo(y);
  });
});
