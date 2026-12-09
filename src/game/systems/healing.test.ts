import { describe, expect, it } from 'vitest';
import type { SimContext } from '@/game/context';
import { Comp, type Health, type Transform } from '@/game/components';
import { Simulation } from '@/game/Simulation';
import { pickupSystem } from './pickups';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

describe('эффективность лечения', () => {
  it('аптечка лечит с учётом healMul', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    const health = ctx.world.get<Health>(simulation.run.player, Comp.Health);
    const transform = ctx.world.get<Transform>(simulation.run.player, Comp.Transform);
    expect(health).toBeDefined();
    expect(transform).toBeDefined();
    if (!health || !transform) return;

    health.hp = 40;
    simulation.run.stats.healMul = 1.2;
    ctx.factory.createPickup(transform.x, transform.y, 'health', 0.25);

    pickupSystem(ctx);

    const expected = Math.round(health.maxHp * 0.25 * 1.2);
    expect(health.hp).toBe(40 + expected);
  });

  it('регенерация умножается на healMul', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    const health = ctx.world.get<Health>(simulation.run.player, Comp.Health);
    if (!health) return;

    health.hp = 50;
    simulation.run.stats.regen = 1;
    simulation.run.stats.healMul = 1.2;
    simulation.update(0.1, 0, 0, 700);

    expect(health.hp).toBeCloseTo(50 + 1.2 * 0.1, 5);
  });
});
