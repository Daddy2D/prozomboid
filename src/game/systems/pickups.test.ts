import { describe, expect, it } from 'vitest';
import type { SimContext } from '@/game/context';
import { Comp, type Pickup, type Renderable } from '@/game/components';
import { Simulation } from '@/game/Simulation';
import { pickupSystem } from './pickups';

const GROUND_CAP = 90;

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

function totalXpOnGround(simulation: Simulation): number {
  let total = 0;
  for (const entity of simulation.world.query(Comp.Pickup)) {
    const pickup = simulation.world.get<Pickup>(entity, Comp.Pickup);
    if (pickup?.kind === 'xp') total += pickup.value;
  }
  return total;
}

describe('pickup merging', () => {
  it('keeps early, sparse drops as individual gems', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);

    ctx.factory.createPickup(4000, 4000, 'xp', 1);
    ctx.factory.createPickup(4010, 4005, 'xp', 2);

    pickupSystem(ctx);

    expect(simulation.world.query(Comp.Pickup)).toHaveLength(2);
  });

  it('merges a crowded pile into a larger gem without losing xp', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);

    for (let index = 0; index < GROUND_CAP + 20; index += 1) {
      ctx.factory.createPickup(
        4000 + (index % 10) * 8,
        4000 + Math.floor(index / 10) * 8,
        'xp',
        1,
      );
    }

    pickupSystem(ctx);

    const pickups = simulation.world.query(Comp.Pickup);
    expect(pickups).toHaveLength(1);
    const pickup = simulation.world.get<Pickup>(pickups[0], Comp.Pickup);
    expect(pickup?.value).toBe(GROUND_CAP + 20);
    const renderable = simulation.world.get<Renderable>(
      pickups[0],
      Comp.Renderable,
    );
    expect(renderable?.radius).toBeGreaterThan(9);
  });

  it('keeps spread-out drops when they cannot be merged', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    const beforeTotalXp = simulation.run.totalXp;

    for (let index = 0; index < GROUND_CAP + 20; index += 1) {
      ctx.factory.createPickup(
        1200 + (index % 11) * 220,
        1200 + Math.floor(index / 11) * 220,
        'xp',
        1,
      );
    }

    pickupSystem(ctx);

    expect(simulation.world.query(Comp.Pickup)).toHaveLength(GROUND_CAP + 20);
    expect(totalXpOnGround(simulation)).toBeCloseTo(GROUND_CAP + 20);
    expect(simulation.run.totalXp).toBe(beforeTotalXp);
  });
});
