import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@/core/events/GameEvents';
import type { SimContext } from '@/game/context';
import { Comp, type BossTag, type Health, type Transform } from '@/game/components';
import { BOSSES, CHAMPION } from '@/game/content/bosses';
import { Simulation } from '@/game/Simulation';
import {
  bossPhasePulseInterval,
  bossStage,
  bossSystem,
} from './bosses';
import { damageEnemy, explode } from './combat';

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

describe('boss mechanics', () => {
  it('moves bosses into phase 2 and the Champion into phase 3', () => {
    const butcher = BOSSES[0];
    expect(bossStage(butcher, 0.7, 1)).toBe(1);
    expect(bossStage(butcher, 0.5, 1)).toBe(2);
    expect(bossStage(CHAMPION, 0.3, 1)).toBe(2);
    expect(bossStage(CHAMPION, 0.25, 1)).toBe(3);
    expect(bossPhasePulseInterval(2)).toBeLessThan(
      bossPhasePulseInterval(1),
    );
    expect(bossPhasePulseInterval(3)).toBeLessThan(
      bossPhasePulseInterval(2),
    );
  });

  it('triggers a phase event and pulse after the boss is enraged', () => {
    const simulation = new Simulation();
    simulation.start(3);
    const ctx = contextOf(simulation);
    simulation.run.time = 100;
    const boss = ctx.factory.createBoss(BOSSES[0], 0, 0, 1, 1);
    const tag = simulation.world.get<BossTag>(boss, Comp.BossTag);
    const transform = simulation.world.get<Transform>(boss, Comp.Transform);
    const health = simulation.world.get<Health>(boss, Comp.Health);
    const player = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!tag || !transform || !health || !player) {
      throw new Error('missing boss test components');
    }
    tag.noticed = true;
    tag.phase = 'chase';
    tag.nextAbilityAt = 999;
    tag.arenaX = 0;
    tag.arenaY = 0;
    player.x = 160;
    player.y = 0;
    health.hp = health.maxHp * 0.4;

    bossSystem(ctx);
    const events: GameEvent[] = [];
    ctx.events.drain(events);

    expect(tag.phase2).toBe(true);
    expect(events.some((event) => event.type === 'bossPhase2')).toBe(true);
    expect(tag.nextPhasePulseAt).toBeGreaterThan(simulation.run.time);

    simulation.run.time = tag.nextPhasePulseAt;
    bossSystem(ctx);
    events.length = 0;
    ctx.events.drain(events);
    expect(events.some((event) => event.type === 'bossPhasePulse')).toBe(
      true,
    );
  });

  for (const def of BOSSES) {
    it(`runs the ${def.id} ability loop without errors`, () => {
      const simulation = new Simulation();
      simulation.start(3);
      const ctx = contextOf(simulation);
      simulation.run.time = 100;

      const boss = ctx.factory.createBoss(def, 0, 0, 1, 1);
      const tag = simulation.world.get<BossTag>(boss, Comp.BossTag);
      const bossTransform = simulation.world.get<Transform>(boss, Comp.Transform);
      const playerTransform = simulation.world.get<Transform>(
        simulation.run.player,
        Comp.Transform,
      );
      const playerHealth = simulation.world.get<Health>(
        simulation.run.player,
        Comp.Health,
      );
      if (!tag || !bossTransform || !playerTransform || !playerHealth) {
        throw new Error('missing boss test components');
      }

      bossTransform.x = 0;
      bossTransform.y = 0;
      bossTransform.px = 0;
      bossTransform.py = 0;
      playerTransform.x = 180;
      playerTransform.y = 0;
      playerTransform.px = 180;
      playerTransform.py = 0;
      playerHealth.hp = 1_000_000;
      playerHealth.maxHp = 1_000_000;

      tag.noticed = true;
      tag.phase = 'chase';
      tag.nextAbilityAt = 0;
      tag.nextSecondaryAt = 4;

      const eventTypes: string[] = [];
      const drained: GameEvent[] = [];

      for (let tick = 0; tick < 900; tick += 1) {
        simulation.run.time += 1 / 60;
        bossSystem(ctx);
        ctx.events.drain(drained);
        for (const event of drained) eventTypes.push(event.type);
      }

      expect(simulation.world.isActive(boss)).toBe(true);
      expect(eventTypes.some((type) => type.startsWith('boss'))).toBe(true);

      if (def.mechanic === 'charger') {
        expect(eventTypes).toContain('bossSlam');
      }
      if (def.mechanic === 'pyromancer') {
        expect(eventTypes).toContain('bossVolley');
      }
      if (def.mechanic === 'druid') {
        expect(eventTypes).toContain('bossZones');
        expect(simulation.world.count(Comp.Zone)).toBeGreaterThan(0);
      }
      if (def.mechanic === 'colossus') {
        expect(eventTypes).toContain('bossSlam');
      }
      if (def.mechanic === 'reaper') {
        expect(
          eventTypes.includes('bossTelegraph') ||
            eventTypes.includes('bossSlam'),
        ).toBe(true);
      }
      if (def.mechanic === 'admiral') {
        expect(eventTypes).toContain('bossSlam');
        expect(eventTypes).toContain('bossVolley');
      }
    });
  }

  it('damages the player with a hostile explosion', () => {
    const simulation = new Simulation();
    simulation.start(1);
    const ctx = contextOf(simulation);
    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    const health = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (!playerTransform || !health) throw new Error('missing player');

    health.hp = 100;
    explode(
      ctx,
      playerTransform.x,
      playerTransform.y,
      100,
      20,
      '#ffffff',
      undefined,
      true,
    );
    expect(health.hp).toBeLessThan(100);
  });

  it('wins the run when the Champion dies', () => {
    const simulation = new Simulation();
    simulation.start(11);
    const ctx = (simulation as unknown as { ctx: SimContext }).ctx;
    const health = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (health) {
      health.hp = 1_000_000;
      health.maxHp = 1_000_000;
    }

    ctx.bosses.devSpawn(ctx, 'champion');
    const bossEntity = simulation.world.query(Comp.BossTag)[0];
    const transform = simulation.world.get<Transform>(
      bossEntity,
      Comp.Transform,
    );
    if (!transform) throw new Error('champion transform missing');

    damageEnemy(ctx, bossEntity, 10_000_000, transform.x, transform.y);
    expect(simulation.run.victory).toBe(true);

    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.phase).toBe('victory');
    expect(simulation.bossHud.finished).toBe(true);
  });
});
