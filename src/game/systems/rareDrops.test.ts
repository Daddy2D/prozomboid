import { describe, expect, it } from 'vitest';
import { RARE_DROP } from '@/app/config';
import type { SimContext } from '@/game/context';
import {
  Comp,
  type Pickup,
  type Transform,
  type Velocity,
} from '@/game/components';
import { Simulation } from '@/game/Simulation';
import { movementSystem } from './movement';
import { pickupSystem } from './pickups';
import { RareDropDirector } from './rareDrops';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

function seedXp(ctx: SimContext, count = RARE_DROP.minXpOnGround): void {
  for (let index = 0; index < count; index += 1) {
    ctx.factory.createPickup(2000 + index * 8, 2000, 'xp', 1);
  }
}

describe('rare quarantine cache', () => {
  it('spawns a guarded cache at the five-minute mark', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    seedXp(ctx);
    const drops = new RareDropDirector();
    drops.reset(7);
    simulation.run.time = RARE_DROP.firstAt;

    drops.update(ctx);

    expect(drops.cacheEntity).not.toBeNull();
    expect(drops.guardEntity).not.toBeNull();
    const hud = drops.hud(ctx);
    expect(hud?.locked).toBe(true);
    const pickup = ctx.world.get<Pickup>(drops.cacheEntity!, Comp.Pickup);
    expect(pickup?.kind).toBe('cache');
    expect(pickup?.locked).toBe(true);
  });

  it('unlocks the cache when its guard is gone', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    seedXp(ctx);
    const drops = new RareDropDirector();
    drops.reset(7);
    simulation.run.time = RARE_DROP.firstAt;
    drops.update(ctx);

    const guard = drops.guardEntity;
    if (guard === null) throw new Error('missing guard');
    ctx.world.destroy(guard);
    drops.update(ctx);

    expect(drops.hud(ctx)?.locked).toBe(false);
  });

  it('starts the XP vacuum and schedules the next cache when collected', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    seedXp(ctx);
    const drops = new RareDropDirector();
    drops.reset(7);
    simulation.run.time = RARE_DROP.firstAt;
    drops.update(ctx);

    drops.collect(ctx);

    expect(simulation.run.xpVacuumUntil).toBeGreaterThan(simulation.run.time);
    expect(drops.cacheEntity).toBeNull();
    expect(drops.nextSpawnAt).toBeGreaterThanOrEqual(
      simulation.run.time + RARE_DROP.minInterval,
    );
    expect(drops.nextSpawnAt).toBeLessThanOrEqual(
      simulation.run.time + RARE_DROP.maxInterval,
    );
  });

  it('pulls distant XP toward the player during the vacuum', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    simulation.run.time = 100;
    simulation.run.xpVacuumUntil = 102;
    const near = ctx.factory.createPickup(1000, 0, 'xp', 1);
    const far = ctx.factory.createPickup(6000, 0, 'xp', 1);

    movementSystem(ctx, 0, 0, 1 / 60);

    const nearVelocity = ctx.world.get<Velocity>(near, Comp.Velocity);
    const farVelocity = ctx.world.get<Velocity>(far, Comp.Velocity);
    expect(nearVelocity?.x).toBeLessThan(0);
    expect(farVelocity?.x).toBeLessThan(0);
    expect(Math.abs(farVelocity?.x ?? 0)).toBeGreaterThan(
      Math.abs(nearVelocity?.x ?? 0),
    );
  });

  it('opens the vacuum when the player reaches an unlocked cache', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    seedXp(ctx);
    const drops = simulation.rareDropDirector;
    drops.reset(7);
    simulation.run.time = RARE_DROP.firstAt;
    drops.update(ctx);

    const cache = drops.cacheEntity;
    const guard = drops.guardEntity;
    if (cache === null || guard === null) throw new Error('missing cache');
    ctx.world.destroy(guard);
    drops.update(ctx);

    const player = ctx.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    const cacheTransform = ctx.world.get<Transform>(cache, Comp.Transform);
    if (!player || !cacheTransform) throw new Error('missing transform');
    cacheTransform.x = player.x + 4;
    cacheTransform.y = player.y;
    cacheTransform.px = cacheTransform.x;
    cacheTransform.py = cacheTransform.y;

    pickupSystem(ctx);

    expect(simulation.run.xpVacuumUntil).toBeGreaterThan(simulation.run.time);
    expect(ctx.world.isActive(cache)).toBe(false);
  });

  it('waits while a boss is active', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    seedXp(ctx);
    simulation.run.time = RARE_DROP.firstAt;
    simulation.devSpawnBoss('butcher');
    const drops = simulation.rareDropDirector;
    drops.reset(7);

    drops.update(ctx);

    expect(drops.cacheEntity).toBeNull();
    expect(drops.nextSpawnAt).toBe(RARE_DROP.firstAt + 20);
  });

  it('waits when there is no XP on the ground', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);
    const drops = new RareDropDirector();
    drops.reset(7);
    simulation.run.time = RARE_DROP.firstAt;

    drops.update(ctx);

    expect(drops.cacheEntity).toBeNull();
    expect(drops.nextSpawnAt).toBe(
      RARE_DROP.firstAt + RARE_DROP.retryDelay,
    );
  });
});
