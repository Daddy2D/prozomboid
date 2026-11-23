import { describe, expect, it } from 'vitest';
import type { SimContext } from '@/game/context';
import { Comp, type EnemyTag, type Health, type Velocity } from '@/game/components';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import { Simulation } from '@/game/Simulation';
import { damageEnemy } from './combat';
import { enemyAbilitySystem } from './enemyAbilities';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

function makeSimulation(): Simulation {
  const simulation = new Simulation();
  simulation.start(5);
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

describe('enemy abilities', () => {
  it('tank ignores bullet damage but takes fire damage', () => {
    const simulation = makeSimulation();
    const ctx = contextOf(simulation);
    const def = ENEMY_BY_ID.get('tank');
    if (!def) throw new Error('tank missing');

    const tank = ctx.factory.createEnemy(def, 200, 0, 1, 1, 1);
    const health = simulation.world.get<Health>(tank, Comp.Health);
    if (!health) throw new Error('health missing');
    const max = health.hp;

    damageEnemy(ctx, tank, 100, 200, 0, 'bullet');
    expect(health.hp).toBe(max);

    damageEnemy(ctx, tank, 100, 200, 0, 'ability');
    expect(health.hp).toBe(max);

    damageEnemy(ctx, tank, 100, 200, 0, 'fire');
    expect(health.hp).toBeLessThan(max);
  });

  it('crawler phases into damage immunity and runner enters a speed burst', () => {
    const simulation = makeSimulation();
    const ctx = contextOf(simulation);
    const crawlerDef = ENEMY_BY_ID.get('crawler');
    const runnerDef = ENEMY_BY_ID.get('runner');
    if (!crawlerDef || !runnerDef) throw new Error('enemy missing');

    const crawler = ctx.factory.createEnemy(crawlerDef, 100, 0, 1, 1, 1);
    const runner = ctx.factory.createEnemy(runnerDef, 140, 0, 1, 1, 1);
    const crawlerTag = simulation.world.get<EnemyTag>(crawler, Comp.EnemyTag);
    const runnerTag = simulation.world.get<EnemyTag>(runner, Comp.EnemyTag);
    if (!crawlerTag || !runnerTag) throw new Error('tags missing');

    crawlerTag.specialNextAt = simulation.run.time;
    runnerTag.specialNextAt = simulation.run.time;
    enemyAbilitySystem(ctx);

    expect(crawlerTag.invulnUntil).toBeGreaterThan(simulation.run.time);
    expect(runnerTag.specialUntil).toBeGreaterThan(simulation.run.time);

    const crawlerHealth = simulation.world.get<Health>(crawler, Comp.Health);
    if (!crawlerHealth) throw new Error('health missing');
    const before = crawlerHealth.hp;
    damageEnemy(ctx, crawler, 100, 100, 0, 'fire');
    expect(crawlerHealth.hp).toBe(before);
  });

  it('brute leaves a slowing zone behind', () => {
    const simulation = makeSimulation();
    const ctx = contextOf(simulation);
    const def = ENEMY_BY_ID.get('brute');
    if (!def) throw new Error('brute missing');

    const brute = ctx.factory.createEnemy(def, 120, 0, 1, 1, 1);
    const tag = simulation.world.get<EnemyTag>(brute, Comp.EnemyTag);
    const velocity = simulation.world.get<Velocity>(brute, Comp.Velocity);
    if (!tag || !velocity) throw new Error('brute components missing');

    velocity.x = 1;
    velocity.y = 0;
    tag.specialNextAt = simulation.run.time;
    const before = simulation.world.count(Comp.Zone);
    enemyAbilitySystem(ctx);

    expect(simulation.world.count(Comp.Zone)).toBeGreaterThan(before);
  });
});
