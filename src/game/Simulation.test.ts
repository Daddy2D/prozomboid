import { describe, expect, it } from 'vitest';
import { WORLD } from '@/app/config';
import { ENEMY_BY_ID } from './content/enemies';
import type { SimContext } from './context';
import { Comp, type Health, type Transform } from './components';
import { MODE_TUNING } from './mode';
import { Simulation } from './Simulation';
import { xpForLevel } from './RunState';
import { damageEnemy, damagePlayer } from './systems/combat';

interface RunResult {
  time: number;
  kills: number;
  level: number;
  phase: string;
  weapons: string[];
}

function contextOf(simulation: Simulation): SimContext {
  return (simulation as unknown as { ctx: SimContext }).ctx;
}

function playHeadless(seed: number, ticks: number): RunResult {
  const simulation = new Simulation();
  simulation.start(seed);

  for (let tick = 0; tick < ticks; tick += 1) {
    let guard = 0;
    while (simulation.phase === 'levelup' && guard < 32) {
      const offer = simulation.pendingOffers[0];
      if (!offer) break;
      simulation.chooseUpgrade(offer.def.id);
      guard += 1;
    }

    if (simulation.phase !== 'running') break;
    simulation.update(1 / 60, 0, 0, 700);
  }

  return {
    time: Number(simulation.run.time.toFixed(3)),
    kills: simulation.run.kills,
    level: simulation.run.level,
    phase: simulation.phase,
    weapons: simulation.run.weapons.map((weapon) => `${weapon.defId}:${weapon.level}`),
  };
}

describe('Simulation', () => {
  it('queues a level-up and resolves it through an upgrade choice', () => {
    const simulation = new Simulation();
    simulation.start(1);
    simulation.run.addXp(xpForLevel(2));

    expect(simulation.run.level).toBe(2);
    expect(simulation.run.pendingLevelUps).toBe(1);

    simulation.update(1 / 60, 0, 0, 700);
    expect(simulation.phase).toBe('levelup');
    expect(simulation.pendingOffers.length).toBeGreaterThan(0);

    const offer = simulation.pendingOffers[0];
    simulation.chooseUpgrade(offer.def.id);

    expect(simulation.phase).toBe('running');
    expect(simulation.run.pendingLevelUps).toBe(0);
  });

  it('applies contract modifiers on top of stage modifiers', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { contractModifierIds: ['blackout'] });

    expect(simulation.run.stageModifierIds).toContain('blackout');
    expect(simulation.run.stageVisibilityMul).toBeLessThan(1);
  });

  it('applies light mode stat and enemy caps', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { mode: 'light' });
    expect(simulation.run.mode).toBe('light');
    expect(MODE_TUNING.light.enemyCap).toBe(300);
    expect(simulation.run.stats.damageMul).toBeCloseTo(0.95);
    expect(simulation.run.stats.xpMul).toBeCloseTo(0.9);

    const enemies = simulation.world.query(Comp.EnemyTag);
    const health = enemies[0]
      ? simulation.world.get<Health>(enemies[0], Comp.Health)
      : null;
    expect(health?.maxHp).toBeCloseTo(12.6);
  });

  it('applies bullet resistance from the armored vest', () => {
    const simulation = new Simulation();
    simulation.start(2, { vitality: 5 });
    const health = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (!health) throw new Error('missing health');
    health.hp = health.maxHp;
    const before = health.hp;
    damagePlayer(contextOf(simulation), 20, true);
    expect(health.hp).toBeLessThan(before);
    expect(before - health.hp).toBeCloseTo(5);
  });

  it('clamps the player to the world and damages them in the edge band', () => {
    const simulation = new Simulation();
    simulation.start(2);
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    const health = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (!transform || !health) throw new Error('missing player');

    health.hp = 100;
    transform.x = WORLD.radius + 500;
    transform.y = 0;
    transform.px = transform.x;
    transform.py = transform.y;
    simulation.run.time = 10;
    simulation.update(1 / 60, 0, 0, 700);

    expect(Math.hypot(transform.x, transform.y)).toBeLessThanOrEqual(
      WORLD.radius + 0.01,
    );
    expect(simulation.run.edgeActive).toBe(true);
    expect(simulation.run.edgeSafeDistance).toBeGreaterThan(0);
    expect(health.hp).toBeLessThan(100);

    const walker = ENEMY_BY_ID.get('walker');
    if (!walker) throw new Error('missing walker');
    const enemy = contextOf(simulation).factory.createEnemy(
      walker,
      WORLD.radius + 400,
      0,
      1,
      1,
      1,
    );
    const enemyTransform = simulation.world.get<Transform>(
      enemy,
      Comp.Transform,
    );
    simulation.update(1 / 60, 0, 0, 700);
    expect(
      Math.hypot(enemyTransform?.x ?? 0, enemyTransform?.y ?? 0),
    ).toBeLessThanOrEqual(WORLD.radius + 0.01);
  });

  it('applies blackout visibility from stage 8', () => {
    const simulation = new Simulation();
    simulation.start(1, {}, { stage: 8 });
    expect(simulation.run.stageModifierIds).toContain('blackout');
    expect(simulation.run.stageVisibilityMul).toBeCloseTo(0.55);
  });

  it('slows the player in harbor water but not on bridges', () => {
    const simulation = new Simulation();
    simulation.start(5);
    simulation.city.ensureAround(-2800, 0, 1600);
    const cells = simulation.city.collectVisible(-4200, -1400, -1400, 1400, []);
    const cell = cells.find((candidate) => candidate.biome === 'harbor');
    const bridge = cell?.bridges[0];
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    const health = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (!cell || !bridge || !transform || !health) {
      throw new Error('missing harbor test data');
    }
    health.hp = 1_000_000;
    health.maxHp = 1_000_000;

    transform.x = cell.x + 20;
    transform.y = cell.y + 20;
    transform.px = transform.x;
    transform.py = transform.y;
    const waterStart = transform.x;
    simulation.update(0.1, 1, 0, 900);
    const waterDistance = transform.x - waterStart;

    transform.x = bridge.x + bridge.w / 2;
    transform.y = bridge.y + bridge.h / 2;
    transform.px = transform.x;
    transform.py = transform.y;
    const bridgeStart = transform.x;
    simulation.update(0.1, 1, 0, 900);
    const bridgeDistance = transform.x - bridgeStart;

    expect(waterDistance).toBeGreaterThan(0);
    expect(bridgeDistance).toBeGreaterThan(waterDistance * 1.5);
  });

  it('spawns a boss at five minutes, wakes it on proximity and pays a reward', () => {
    const simulation = new Simulation();
    simulation.start(7);
    const ctx = contextOf(simulation);

    const playerHealth = simulation.world.get<Health>(
      simulation.run.player,
      Comp.Health,
    );
    if (playerHealth) playerHealth.hp = 1_000_000;

    expect(simulation.bossHud.active).toBeNull();
    expect(simulation.bossHud.nextBossIn).toBeCloseTo(300, 0);

    simulation.run.time = 300.1;
    simulation.update(1 / 60, 0, 0, 900);

    expect(simulation.world.count(Comp.BossTag)).toBe(1);
    expect(simulation.bossHud.active).not.toBeNull();
    expect(simulation.bossHud.active?.noticed).toBe(false);
    expect(simulation.bossHud.active?.biomeId).toBe('industrial');

    const active = simulation.bossHud.active;
    if (!active) throw new Error('missing active boss');
    expect(
      Math.hypot(active.x - -1400, active.y - -1400),
    ).toBeLessThan(1200);

    // While the first boss is alive, advancing time must not spawn another.
    simulation.run.time += 600;
    ctx.bosses.update(ctx, 900);
    expect(simulation.world.count(Comp.BossTag)).toBe(1);

    const bossEntity = simulation.world.query(Comp.BossTag)[0];
    const bossTransform = simulation.world.get<Transform>(
      bossEntity,
      Comp.Transform,
    );
    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!bossTransform || !playerTransform) throw new Error('missing transform');

    playerTransform.x = bossTransform.x + 100;
    playerTransform.y = bossTransform.y;
    playerTransform.px = playerTransform.x;
    playerTransform.py = playerTransform.y;

    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.bossHud.active?.noticed).toBe(true);

    const goldBefore = simulation.run.bonusGold;
    damageEnemy(ctx, bossEntity, 1_000_000, bossTransform.x, bossTransform.y);

    expect(simulation.world.count(Comp.BossTag)).toBe(0);
    expect(simulation.bossHud.active).toBeNull();
    expect(simulation.run.bossesDefeated).toBe(1);
    expect(simulation.run.bonusGold).toBeGreaterThan(goldBefore);
    expect(simulation.bossHud.nextBossIn).toBeGreaterThan(290);
  });

  it('cycles time of day and applies night visibility and enemy modifiers', () => {
    const simulation = new Simulation();
    simulation.start(3);
    simulation.run.time = 130;
    simulation.update(1 / 60, 0, 0, 900);

    expect(['dusk', 'night']).toContain(simulation.run.dayPhase);
    expect(simulation.run.visibility).toBeLessThan(1);
    expect(simulation.run.enemySpeedMul).toBeGreaterThan(1);
    expect(simulation.run.spawnRateMul).toBeGreaterThanOrEqual(1);
  });

  it('records starter weapon and biome discoveries in the codex', () => {
    const simulation = new Simulation();
    simulation.start(9);
    const ctx = contextOf(simulation);

    expect(simulation.run.codex.biomes).toContain('center');
    expect(
      simulation.run.codex.weapons[simulation.run.startingWeaponId],
    ).toBeGreaterThan(0);

    const enemy = simulation.world.query(Comp.EnemyTag)[0];
    const transform = simulation.world.get<Transform>(
      enemy,
      Comp.Transform,
    );
    const enemyTag = simulation.world.get<{ defId: string }>(
      enemy,
      Comp.EnemyTag,
    );
    if (!transform || !enemyTag) throw new Error('missing enemy data');
    damageEnemy(
      ctx,
      enemy,
      1_000_000,
      transform.x,
      transform.y,
      'bullet',
      false,
      'pistol',
    );

    expect(simulation.run.codex.enemies[enemyTag.defId]).toBeGreaterThan(0);
    expect(simulation.run.damageByWeapon.pistol).toBeGreaterThan(0);
  });

  it('grants the church aura near a cemetery chapel', () => {
    const simulation = new Simulation();
    simulation.start(5);
    simulation.city.ensureAround(-1400, 1400, 1800);
    const cells = simulation.city.collectVisible(-3400, -600, 600, 3400, []);
    const church = cells
      .flatMap((cell) => cell.buildings)
      .filter((building) => building.kind === 'chapel')
      .find(
        (building) =>
          simulation.city.biomeAt(
            building.x + building.w / 2,
            building.y + building.h / 2,
          ) === 'cemetery',
      );
    expect(church).toBeDefined();
    if (!church) return;

    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!playerTransform) throw new Error('missing player transform');
    playerTransform.x = church.x + church.w / 2;
    playerTransform.y = church.y + church.h / 2;
    playerTransform.px = playerTransform.x;
    playerTransform.py = playerTransform.y;

    simulation.run.time = 10;
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.run.biome).toBe('cemetery');
    expect(simulation.run.cemeteryAura).toBe(true);
  });

  it('warns about a metro train and then launches it through the biome', () => {
    const simulation = new Simulation();
    simulation.start(5);
    const ctx = contextOf(simulation);
    const playerTransform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!playerTransform) throw new Error('missing player transform');
    playerTransform.x = 1400;
    playerTransform.y = -1400;
    playerTransform.px = 1400;
    playerTransform.py = -1400;

    simulation.run.time = 19;
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.run.biome).toBe('metro');
    expect(simulation.metroSnapshot.phase).toBe('warning');

    simulation.run.time += 5;
    simulation.update(1 / 60, 0, 0, 900);
    const train = simulation.metroSnapshot;
    expect(train.phase).toBe('active');
    expect(train.length).toBeGreaterThan(500);
    expect(
      ctx.metro.blocksProjectile(train.x, train.y, 4),
    ).toBe(true);
  });

  it('is deterministic for the same seed and inputs', () => {
    const first = playHeadless(12345, 1800);
    const second = playHeadless(12345, 1800);

    expect(first).toEqual(second);
    expect(first.kills).toBeGreaterThan(0);
    expect(first.time).toBeGreaterThan(0);
  });

  it('produces different runs for different seeds', () => {
    const first = playHeadless(1, 900);
    const second = playHeadless(2, 900);

    expect(first).not.toEqual(second);
  });

  it('возвращает игрока в бой с половиной HP после смерти', () => {
    const simulation = new Simulation();
    simulation.start(1);
    const ctx = contextOf(simulation);
    const health = ctx.world.get<Health>(simulation.run.player, Comp.Health);
    expect(health).toBeDefined();
    if (!health) return;

    health.hp = 0;
    simulation.update(1 / 60, 0, 0, 700);
    expect(simulation.phase).toBe('dead');

    simulation.revivePlayer();

    expect(simulation.phase).toBe('running');
    expect(health.hp).toBeCloseTo(health.maxHp * 0.5, 5);
    expect(simulation.run.playerInvulnUntil).toBeGreaterThan(simulation.run.time);
    expect(simulation.run.adReviveUsed).toBe(true);
  });

  it('не воскрешает, если забег не закончен', () => {
    const simulation = new Simulation();
    simulation.start(1);
    simulation.revivePlayer();
    expect(simulation.phase).toBe('running');
  });

  it('реролл доступен один раз за забег', () => {
    const simulation = new Simulation();
    simulation.start(1);
    simulation.run.addXp(xpForLevel(2));
    simulation.update(1 / 60, 0, 0, 700);
    expect(simulation.phase).toBe('levelup');

    expect(simulation.rerollOffers()).toBe(true);
    expect(simulation.pendingOffers).toHaveLength(3);
    expect(simulation.rerollOffers()).toBe(false);
  });
});
