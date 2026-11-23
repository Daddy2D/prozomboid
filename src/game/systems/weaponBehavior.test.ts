import { describe, expect, it } from 'vitest';
import {
  Comp,
  type Beam,
  type Transform,
  type Velocity,
} from '@/game/components';
import { Simulation } from '@/game/Simulation';

function makeSimulation(): Simulation {
  const simulation = new Simulation();
  simulation.start(9);
  return simulation;
}

function equip(simulation: Simulation, defId: string, level = 1): void {
  simulation.run.weapons.length = 0;
  simulation.run.weapons.push({ defId, level, timer: 0, spin: 0 });
}

describe('weapon aim modes', () => {
  it('laser creates a persistent beam with a minimum useful length', () => {
    const simulation = makeSimulation();
    equip(simulation, 'laser', 3);
    simulation.update(1 / 60, 0, 0, 900);

    expect(simulation.world.count(Comp.Beam)).toBeGreaterThan(0);
    const beamEntity = simulation.world.query(Comp.Beam)[0];
    const beam = simulation.world.get<Beam>(beamEntity, Comp.Beam);
    if (!beam) throw new Error('beam missing');
    expect(Math.hypot(beam.x2 - beam.x1, beam.y2 - beam.y1)).toBeGreaterThanOrEqual(240);
    expect(beam.ttl).toBeGreaterThan(0.5);
  });

  it('flamethrower fires one projectile at a time in a rotating sequence', () => {
    const simulation = makeSimulation();
    equip(simulation, 'flamer', 1);
    simulation.run.xpToNext = 1_000_000;
    const weapon = simulation.run.weapons[0];

    simulation.update(1 / 60, 0, 0, 900);

    expect(simulation.world.count(Comp.Projectile)).toBe(1);
    expect(weapon.sequenceCount).toBe(8);
    expect(weapon.sequenceRemaining).toBe(7);

    for (let tick = 0; tick < 65; tick += 1) {
      simulation.update(1 / 60, 0, 0, 900);
    }
    expect(weapon.sequenceIndex).toBeGreaterThanOrEqual(2);
  });

  it('shotgun fires around the movement direction', () => {
    const simulation = makeSimulation();
    equip(simulation, 'shotgun', 3);
    const transform = simulation.world.get<Transform>(
      simulation.run.player,
      Comp.Transform,
    );
    if (!transform) throw new Error('player transform missing');
    transform.rot = 0;

    simulation.update(1 / 60, 0, 0, 900);

    const projectiles = simulation.world.query(Comp.Projectile);
    expect(projectiles.length).toBeGreaterThanOrEqual(3);
    for (const entity of projectiles) {
      const velocity = simulation.world.get<Velocity>(entity, Comp.Velocity);
      expect(velocity?.x ?? 0).toBeGreaterThan(0);
    }
  });

  it('spreads multishot bullets instead of stacking them on one point', () => {
    const simulation = makeSimulation();
    equip(simulation, 'pistol', 1);
    simulation.run.stats.amountBonus = 2;
    simulation.update(1 / 60, 0, 0, 900);

    const projectiles = simulation.world.query(Comp.Projectile);
    expect(projectiles.length).toBe(3);
    const angles = projectiles.map((entity) => {
      const velocity = simulation.world.get<Velocity>(entity, Comp.Velocity);
      return Math.atan2(velocity?.y ?? 0, velocity?.x ?? 0);
    });
    expect(new Set(angles.map((angle) => angle.toFixed(3))).size).toBe(3);
    const damage = simulation.world.get<
      import('@/game/components').Projectile
    >(projectiles[0], Comp.Projectile)?.damage ?? 0;
    expect(damage).toBeLessThan(12);
  });

  it('caps explosive multishot and fires a mirrored backfire shot', () => {
    const simulation = makeSimulation();
    equip(simulation, 'grenade', 1);
    simulation.run.stats.amountBonus = 2;
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.world.count(Comp.Projectile)).toBe(2);

    const backfire = makeSimulation();
    equip(backfire, 'pistol', 1);
    backfire.run.stats.amountBonus = 2;
    backfire.run.stats.backfireChance = 1;
    backfire.update(1 / 60, 0, 0, 900);
    expect(backfire.world.count(Comp.Projectile)).toBe(6);
  });

  it('grenade launcher accepts a random direction without a target', () => {
    const simulation = makeSimulation();
    equip(simulation, 'grenade', 1);
    simulation.update(1 / 60, 0, 0, 900);
    expect(simulation.world.count(Comp.Projectile)).toBeGreaterThan(0);
  });
});
