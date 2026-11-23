import { describe, expect, it } from 'vitest';
import { World } from '@/core/ecs/World';
import { Random } from '@/core/math/Random';
import { RunState } from '@/game/RunState';
import { EVOLUTIONS } from './evolutions';
import { EVOLUTION_UPGRADES, rollOffers, UPGRADE_BY_ID } from './upgrades';
import { WEAPON_BY_ID } from './weapons';

function contextOf(run: RunState) {
  return { run, world: new World(), player: 0 };
}

function maxWeapon(run: RunState, id: string): void {
  const maxLevel = WEAPON_BY_ID.get(id)?.maxLevel ?? 1;
  run.setStartingWeapon(id);
  while (run.weaponLevel(id) < maxLevel) run.addWeaponLevel(id);
}

describe('weapon evolutions', () => {
  it('references existing base weapons and reachable passives', () => {
    for (const evolution of EVOLUTIONS) {
      const base = WEAPON_BY_ID.get(evolution.baseWeaponId);
      const passive = UPGRADE_BY_ID.get(`passive:${evolution.passiveId}`);
      expect(base).toBeDefined();
      expect(passive).toBeDefined();
      expect(passive?.maxLevel ?? 0).toBeGreaterThanOrEqual(
        evolution.passiveLevel,
      );
      expect(WEAPON_BY_ID.get(evolution.weapon.id)).toBe(evolution.weapon);
    }
  });

  it('unlocks only when the base weapon is maxed and the passive is ready', () => {
    const run = new RunState();
    maxWeapon(run, 'shotgun');
    run.passiveLevels.set('might', 4);

    const def = EVOLUTION_UPGRADES.find(
      (upgrade) => upgrade.id === 'evolution:kartech',
    );
    if (!def) throw new Error('missing kartech evolution');

    expect(def.available(contextOf(run))).toBe(false);
    run.passiveLevels.set('might', 5);
    expect(def.available(contextOf(run))).toBe(true);
  });

  it('guarantees the evolution card in a level-up roll', () => {
    const run = new RunState();
    maxWeapon(run, 'shotgun');
    run.passiveLevels.set('might', 5);

    const offers = rollOffers(contextOf(run), new Random(5), 3);

    expect(offers).toHaveLength(3);
    expect(
      offers.some(
        (offer) =>
          offer.def.kind === 'evolution' &&
          offer.def.id === 'evolution:kartech',
      ),
    ).toBe(true);
  });

  it('replaces the base weapon, keeps the passive, and stays out of the pool', () => {
    const run = new RunState();
    maxWeapon(run, 'shotgun');
    run.passiveLevels.set('might', 5);
    const beforeCount = run.weapons.length;

    const evolution = EVOLUTIONS.find((entry) => entry.id === 'kartech');
    const def = EVOLUTION_UPGRADES.find(
      (upgrade) => upgrade.id === 'evolution:kartech',
    );
    if (!evolution || !def) throw new Error('missing kartech evolution');

    def.apply(contextOf(run));

    expect(run.weaponLevel('shotgun')).toBe(0);
    expect(run.weaponLevel('kartech')).toBe(1);
    expect(run.weapons).toHaveLength(beforeCount);
    expect(run.passiveLevels.get('might')).toBe(5);
    expect(run.codex.weapons.kartech).toBe(1);
    expect(def.available(contextOf(run))).toBe(false);
  });
});
