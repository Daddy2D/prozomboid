import { describe, expect, it } from 'vitest';
import type { SimContext } from '@/game/context';
import { Comp, type Health } from '@/game/components';
import { Simulation } from '@/game/Simulation';
import { UPGRADES } from './upgrades';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

const vitality = UPGRADES.find((upgrade) => upgrade.id === 'passive:vitality');

describe('upgrade «Живучесть»', () => {
  it('даёт +20 к максимуму HP и +10% к эффективности лечения', () => {
    expect(vitality).toBeDefined();
    if (!vitality) return;

    const simulation = new Simulation();
    simulation.start(1);
    const ctx = contextOf(simulation);
    const health = ctx.world.get<Health>(simulation.run.player, Comp.Health);
    expect(health).toBeDefined();
    if (!health) return;

    const beforeMax = health.maxHp;
    const beforeMul = simulation.run.stats.healMul;

    vitality.apply({ run: simulation.run, world: simulation.world, player: simulation.run.player });

    expect(health.maxHp).toBe(beforeMax + 20);
    expect(simulation.run.stats.healMul).toBeCloseTo(beforeMul + 0.1);
  });

  it('не лечит мгновенно', () => {
    const simulation = new Simulation();
    simulation.start(1);
    const ctx = contextOf(simulation);
    const health = ctx.world.get<Health>(simulation.run.player, Comp.Health);
    if (!health || !vitality) return;
    health.hp = 40;

    vitality.apply({ run: simulation.run, world: simulation.world, player: simulation.run.player });

    expect(health.hp).toBe(40);
  });
});
