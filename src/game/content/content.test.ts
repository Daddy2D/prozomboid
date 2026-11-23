import { describe, expect, it } from 'vitest';
import { World } from '@/core/ecs/World';
import { Random } from '@/core/math/Random';
import { RunState } from '@/game/RunState';
import { rollOffers, UPGRADES } from './upgrades';
import { META_UPGRADES, metaCost } from './meta';
import { BOSSES, CHAMPION } from './bosses';
import { ENEMIES } from './enemies';
import { dailyForDate } from './daily';
import { rollStageModifiers } from './stageModifiers';
import { STARTING_WEAPONS, WEAPONS } from './weapons';

describe('content', () => {
  it('spreads enemy introductions across the run', () => {
    const baseEnemyTimes = [
      'walker',
      'crawler',
      'runner',
      'spitter',
      'bloater',
      'bomber',
      'brute',
      'tank',
    ].map((id) => ENEMIES.find((enemy) => enemy.id === id)?.minTime);
    expect(baseEnemyTimes).toEqual([0, 60, 120, 210, 300, 390, 480, 570]);
    expect(
      ENEMIES.find((enemy) => enemy.id === 'crawler')?.ability,
    ).toBe('phase');
    expect(
      ENEMIES.find((enemy) => enemy.id === 'runner')?.ability,
    ).toBe('burst');
    expect(
      ENEMIES.find((enemy) => enemy.id === 'brute')?.ability,
    ).toBe('slime');
    expect(
      ENEMIES.find((enemy) => enemy.id === 'tank')?.ability,
    ).toBe('bulletImmune');
    expect(
      ENEMIES.find((enemy) => enemy.id === 'screamer')?.ability,
    ).toBe('summon');
    expect(
      ENEMIES.find((enemy) => enemy.id === 'burrower')?.ability,
    ).toBe('burrow');
    expect(
      ENEMIES.filter((enemy) => enemy.miniBoss),
    ).toHaveLength(6);
    expect(
      ENEMIES.filter(
        (enemy) =>
          enemy.biomes &&
          enemy.biomes.length === 1 &&
          enemy.miniBoss,
      ),
    ).toHaveLength(6);
  });

  it('has six bosses with mechanics and meaningful rewards', () => {
    expect(BOSSES).toHaveLength(6);
    expect(new Set(BOSSES.map((boss) => boss.mechanic)).size).toBe(6);

    for (const boss of BOSSES) {
      expect(boss.detectRadius).toBeGreaterThan(0);
      expect(boss.reward.gold).toBeGreaterThan(0);
      expect(boss.reward.text.length).toBeGreaterThan(10);
      expect(Math.max(boss.hp, boss.speed, boss.damage, boss.radius)).toBeGreaterThan(0);
    }
  });

  it('defines a final Champion who combines every boss mechanic', () => {
    expect(CHAMPION.mechanic).toBe('champion');
    expect(CHAMPION.hp).toBeGreaterThanOrEqual(6000);
    expect(CHAMPION.chargeCooldown).toBeGreaterThan(0);
    expect(CHAMPION.volleyCount).toBeGreaterThan(0);
    expect(CHAMPION.zoneCount).toBeGreaterThan(0);
    expect(CHAMPION.stompRadius).toBeGreaterThan(0);
    expect(CHAMPION.markRadius).toBeGreaterThan(0);
    expect(CHAMPION.blinkDistance).toBeGreaterThan(0);
    expect(CHAMPION.reward.gold).toBeGreaterThan(0);
  });

  it('offers several weapon archetypes, including explosive ones', () => {
    expect(WEAPONS.length).toBeGreaterThanOrEqual(8);
    expect([...STARTING_WEAPONS]).toEqual([
      'pistol',
      'shotgun',
      'rocket',
      'grenade',
      'laser',
    ]);

    const explosive = WEAPONS.filter((weapon) => (weapon.explosionRadius ?? 0) > 0);
    expect(explosive.length).toBeGreaterThanOrEqual(2);
    for (const weapon of explosive) {
      expect(weapon.explosionDamage).toBeGreaterThan(0);
      expect(weapon.kind).toBe('explosive');
    }

    const smg = WEAPONS.find((weapon) => weapon.id === 'smg');
    expect(smg?.range).toBe(200);
    expect(smg?.spread).toBeCloseTo(0.52);
  });

  it('builds three deterministic daily tasks per UTC date', () => {
    const first = dailyForDate('2026-11-07');
    const second = dailyForDate('2026-11-07');
    expect(first).toHaveLength(3);
    expect(first.map((task) => task.id)).toEqual(second.map((task) => task.id));
    expect(new Set(first.map((task) => task.id)).size).toBe(3);
    expect(new Set(first.map((task) => task.biome)).size).toBeGreaterThan(0);
  });

  it('rolls a fixed stage modifier plus one random modifier', () => {
    const modifiers = rollStageModifiers(3, new Random(7));
    expect(modifiers).toHaveLength(2);
    expect(modifiers[0].id).toBe('elite');
    expect(new Set(modifiers.map((modifier) => modifier.id)).size).toBe(2);
    expect(rollStageModifiers(6, new Random(1))[0].id).toBe('storm');
    expect(rollStageModifiers(10, new Random(1))[0].id).toBe('champion');
    expect(rollStageModifiers(11, new Random(1))[0].id).toBe('standard');
  });

  it('exposes every weapon through the level-up pool', () => {
    const weaponUpgradeIds = new Set(
      UPGRADES.filter((upgrade) => upgrade.kind === 'weapon').map(
        (upgrade) => upgrade.id,
      ),
    );
    for (const weapon of WEAPONS) {
      expect(weaponUpgradeIds.has(`weapon:${weapon.id}`)).toBe(true);
    }
  });

  it('guarantees a new weapon card while unowned weapons remain', () => {
    const run = new RunState();
    const world = new World();
    const rng = new Random(123);
    const offers = rollOffers({ run, world, player: 0 }, rng, 3);

    expect(offers).toHaveLength(3);
    expect(
      offers.some(
        (offer) => offer.def.kind === 'weapon' && offer.currentLevel === 0,
      ),
    ).toBe(true);
  });

  it('keeps the workshop as a long-term gold sink', () => {
    let total = 0;

    for (const def of META_UPGRADES) {
      const first = metaCost(def, 0);
      const last = metaCost(def, def.maxLevel - 1);
      expect(first).toBeGreaterThanOrEqual(130);
      expect(last).toBeGreaterThan(first * 5);

      for (let level = 0; level < def.maxLevel; level += 1) {
        total += metaCost(def, level);
      }
    }

    // Old linear prices totalled ~3.7k; one long run could buy everything.
    expect(total).toBeGreaterThan(30_000);
  });
});
