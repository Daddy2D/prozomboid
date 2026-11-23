import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type EnemyTag,
  type Transform,
} from '@/game/components';
import {
  CLASS_BY_ID,
  type AbilityCastResult,
  type ClassDef,
  type TurretState,
} from '@/game/content/classes';
import { WEAPON_BY_ID } from '@/game/content/weapons';
import type { SimContext } from '@/game/context';
import type { RunState } from '@/game/RunState';
import { clampToWorld, isInsideWorld } from '@/game/world';
import { damageEnemy, explode } from './combat';

const enemyScratch: Entity[] = [];
const turretScratch: Entity[] = [];

export function classAbilityRank(level: number): 0 | 1 | 2 | 3 {
  if (level >= 15) return 3;
  if (level >= 10) return 2;
  if (level >= 5) return 1;
  return 0;
}

export function engineerWallLimit(run: RunState): number {
  return 2 + (classAbilityRank(run.level) >= 2 ? 1 : 0);
}

function ready(run: RunState, def: ClassDef): boolean {
  const state = run.classState;
  if (def.charges !== undefined) return state.charges > 0;
  return run.time >= state.cooldownUntil;
}

function spend(run: RunState, def: ClassDef): void {
  const state = run.classState;
  const rank = classAbilityRank(run.level);
  if (def.charges !== undefined) {
    state.charges = Math.max(0, state.charges - 1);
    if (state.charges === 0) {
      state.refillAt =
        run.time + (def.refill ?? 15) * (1 - 0.06 * rank);
    }
  } else {
    state.cooldownUntil = run.time + def.cooldown * (1 - 0.08 * rank);
  }
}

function nearestEnemy(
  ctx: SimContext,
  x: number,
  y: number,
  range: number,
): Entity | null {
  const candidates = ctx.spatial.queryInto(x, y, range, turretScratch);
  let best: Entity | null = null;
  let bestDistance = range * range;
  for (const enemy of candidates) {
    if (!ctx.world.isActive(enemy) || !ctx.world.has(enemy, Comp.EnemyTag)) {
      continue;
    }
    const transform = ctx.world.get<Transform>(enemy, Comp.Transform);
    if (!transform) continue;
    const dx = transform.x - x;
    const dy = transform.y - y;
    const distance = dx * dx + dy * dy;
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = enemy;
    }
  }
  return best;
}

function findFreeSpot(
  ctx: SimContext,
  x: number,
  y: number,
  radius: number,
): { x: number; y: number } | null {
  const clamped = clampToWorld(x, y);
  for (let ring = 0; ring <= 10; ring += 1) {
    const distance = ring * 32;
    const steps = ring === 0 ? 1 : 12;
    for (let index = 0; index < steps; index += 1) {
      const angle = (index / steps) * Math.PI * 2;
      const candidateX = clamped.x + Math.cos(angle) * distance;
      const candidateY = clamped.y + Math.sin(angle) * distance;
      if (!isInsideWorld(candidateX, candidateY, radius + 4)) continue;
      if (ctx.city.overlaps(candidateX, candidateY, radius, 'player')) {
        continue;
      }
      return { x: candidateX, y: candidateY };
    }
  }
  return null;
}

export function useClassAbility(
  ctx: SimContext,
  x: number,
  y: number,
): AbilityCastResult {
  const { run, world } = ctx;
  if (run.classId === 'none') return 'failed';
  const def = CLASS_BY_ID.get(run.classId);
  if (!def) return 'failed';
  const state = run.classState;
  const rank = classAbilityRank(run.level);
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return 'failed';
  const playerDistance = Math.hypot(
    playerTransform.x - x,
    playerTransform.y - y,
  );

  if (run.classId === 'engineer') {
    if (state.walls.length >= engineerWallLimit(run)) return 'failed';
    if (!state.engineerStart) {
      if (!ready(run, def)) return 'failed';
      if (playerDistance > 600) return 'failed';
      if (!isInsideWorld(x, y, 12)) return 'failed';
      state.engineerStart = { x, y };
      return 'pending';
    }
    const start = state.engineerStart;
    const dx = x - start.x;
    const dy = y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 12) return 'failed';
    const ux = dx / length;
    const uy = dy / length;
    const wallLength = 220;
    const end = clampToWorld(
      start.x + ux * wallLength,
      start.y + uy * wallLength,
    );
    if (
      ctx.city.overlaps(start.x, start.y, 8, 'player') ||
      ctx.city.overlaps(end.x, end.y, 8, 'player')
    ) {
      return 'failed';
    }
    state.walls.push({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      until: run.time + 12 + rank * 2,
    });
    state.engineerStart = null;
    spend(run, def);
    return 'cast';
  }

  if (!ready(run, def)) return 'failed';
  const maxRange = run.classId === 'sniper' ? 900 : 600;
  if (playerDistance > maxRange) return 'failed';

  switch (run.classId) {
    case 'operative':
      explode(ctx, x, y, 150 + rank * 12, 120 * (1 + 0.2 * rank), '#e0782e');
      spend(run, def);
      return 'cast';
    case 'spy': {
      if (playerDistance > 600) return 'failed';
      const spot = findFreeSpot(ctx, x, y, 14);
      if (!spot) return 'failed';
      playerTransform.x = spot.x;
      playerTransform.y = spot.y;
      playerTransform.px = spot.x;
      playerTransform.py = spot.y;
      run.playerInvulnUntil = run.time + 0.5 + rank * 0.1;
      spend(run, def);
      return 'cast';
    }
    case 'puppeteer': {
      if (playerDistance > 600) return 'failed';
      const spot = findFreeSpot(ctx, x, y, 16);
      if (!spot) return 'failed';
      state.decoy = {
        x: spot.x,
        y: spot.y,
        hp: 150 * (1 + 0.2 * rank),
        maxHp: 150 * (1 + 0.2 * rank),
        until: run.time + 15 + rank * 2,
      };
      spend(run, def);
      return 'cast';
    }
    case 'assault': {
      if (playerDistance > 600) return 'failed';
      const spot = findFreeSpot(ctx, x, y, 12);
      if (!spot) return 'failed';
      const candidates = run.weapons
        .filter((weapon) => {
          const weaponDef = WEAPON_BY_ID.get(weapon.defId);
          return weaponDef && weaponDef.aim !== 'movement';
        })
        .sort((a, b) => b.level - a.level);
      const snapshot = candidates[0] ?? run.weapons[0];
      if (!snapshot) return 'failed';
      state.turrets.push({
        x: spot.x,
        y: spot.y,
        defId: snapshot.defId,
        level: snapshot.level,
        until: run.time + 15 + rank * 2,
        timer: 0,
      });
      spend(run, def);
      return 'cast';
    }
    case 'medic':
      ctx.factory.createZone(x, y, 160 + rank * 10, 8 + rank, 1, '#9fb79f', {
        healPerSecond: 6 * (1 + 0.2 * rank),
      });
      spend(run, def);
      return 'cast';
    case 'chemist':
      ctx.factory.createZone(x, y, 150 + rank * 10, 10, 1, '#8a7f45', {
        enemySlowFactor: Math.max(0.35, 0.6 - rank * 0.04),
        damagePerSecond: 10 * (1 + 0.2 * rank),
      });
      spend(run, def);
      return 'cast';
    case 'hunter':
      ctx.factory.createZone(x, y, 200 + rank * 12, 3 + rank * 0.5, 1, '#d8c7a0', {
        enemySlowFactor: Math.max(0.02, 0.05 - rank * 0.005),
      });
      spend(run, def);
      return 'cast';
    case 'sniper': {
      const dx = x - playerTransform.x;
      const dy = y - playerTransform.y;
      const distance = Math.hypot(dx, dy) || 1;
      const range = Math.min(900, distance);
      ctx.factory.createBeam(
        playerTransform.x,
        playerTransform.y,
        playerTransform.x + (dx / distance) * range,
        playerTransform.y + (dy / distance) * range,
        12 + rank * 2,
        0.18,
        900 * (1 + 0.25 * rank),
        '#e6ddc4',
        'class:sniper',
      );
      spend(run, def);
      return 'cast';
    }
    case 'psionic': {
      const radius = 220 + rank * 20;
      const candidates = ctx.spatial.queryInto(x, y, radius, enemyScratch);
      for (const enemy of candidates) {
        if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) {
          continue;
        }
        if (world.has(enemy, Comp.BossTag)) continue;
        const transform = world.get<Transform>(enemy, Comp.Transform);
        if (!transform) continue;
        const dx = transform.x - x;
        const dy = transform.y - y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance > radius) continue;
        const tag = world.get<EnemyTag>(enemy, Comp.EnemyTag);
        if (tag) {
          tag.knockbackX = (dx / distance) * 900;
          tag.knockbackY = (dy / distance) * 900;
          tag.knockbackUntil = run.time + 0.3;
        }
        damageEnemy(
          ctx,
          enemy,
          30 * (1 + 0.2 * rank),
          transform.x,
          transform.y,
          'ability',
          true,
          'class',
        );
      }
      ctx.effects.shockwave(x, y, radius, '#c9b48a', 0.55, 7);
      ctx.run.shake = Math.max(ctx.run.shake, 0.5);
      spend(run, def);
      return 'cast';
    }
  }
  return 'failed';
}

function fireTurret(
  ctx: SimContext,
  turret: TurretState,
): void {
  const def = WEAPON_BY_ID.get(turret.defId);
  if (!def) return;
  const target = nearestEnemy(ctx, turret.x, turret.y, 500);
  if (!target) return;
  const transform = ctx.world.get<Transform>(target, Comp.Transform);
  if (!transform) return;

  const dx = transform.x - turret.x;
  const dy = transform.y - turret.y;
  const distance = Math.hypot(dx, dy) || 1;
  const angle = Math.atan2(dy, dx);
  const rank = classAbilityRank(ctx.run.level);
  const damage =
    def.damage *
    (1 + 0.25 * (turret.level - 1)) *
    ctx.run.stats.damageMul *
    (0.7 + rank * 0.05);
  const ttl = (def.range / def.projectileSpeed) * 1.2;

  if (def.kind === 'beam') {
    ctx.factory.createBeam(
      turret.x,
      turret.y,
      turret.x + Math.cos(angle) * Math.min(def.range, distance),
      turret.y + Math.sin(angle) * Math.min(def.range, distance),
      Math.max(5, def.radius * 1.4),
      (def.beamDuration ?? 0.55) * 0.8,
      damage * 0.8,
      def.color,
      `turret:${def.id}`,
    );
  } else {
    ctx.factory.createProjectile(
      turret.x + Math.cos(angle) * 12,
      turret.y + Math.sin(angle) * 12,
      Math.cos(angle) * def.projectileSpeed,
      Math.sin(angle) * def.projectileSpeed,
      damage,
      0,
      ttl,
      def.color,
      def.radius,
      def.explosionRadius ?? 0,
      (def.explosionDamage ?? 0) *
        (1 + 0.25 * (turret.level - 1)) *
        ctx.run.stats.damageMul *
        (0.7 + rank * 0.05),
      false,
      def.damageType ??
        (def.kind === 'explosive'
          ? 'explosive'
          : def.kind === 'spray'
            ? 'fire'
            : 'bullet'),
      `turret:${def.id}`,
    );
  }
  ctx.events.emit({ type: 'shoot', variant: def.id });
  turret.timer =
    Math.max(0.2, def.baseCooldown * Math.pow(0.93, turret.level - 1) * 1.15);
}

export function classAbilitySystem(ctx: SimContext, dt: number): void {
  const { run, world } = ctx;
  const state = run.classState;

  if (
    state.maxCharges > 0 &&
    state.charges <= 0 &&
    state.refillAt > 0 &&
    run.time >= state.refillAt
  ) {
    state.charges = state.maxCharges;
    state.refillAt = 0;
  }

  state.walls = state.walls.filter((wall) => wall.until > run.time);

  if (state.decoy) {
    if (state.decoy.until <= run.time || state.decoy.hp <= 0) {
      state.decoy = null;
    } else {
      const enemies = ctx.spatial.queryInto(
        state.decoy.x,
        state.decoy.y,
        90,
        enemyScratch,
      );
      for (const enemy of enemies) {
        if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) {
          continue;
        }
        const transform = world.get<Transform>(enemy, Comp.Transform);
        if (!transform) continue;
        const distance = Math.hypot(
          transform.x - state.decoy.x,
          transform.y - state.decoy.y,
        );
        if (distance > 52) continue;
        const tag = world.get<EnemyTag>(enemy, Comp.EnemyTag);
        state.decoy.hp -= Math.min(18, (tag?.damage ?? 5) * 0.35) * dt;
      }
    }
  }

  state.turrets = state.turrets.filter((turret) => turret.until > run.time);
  for (const turret of state.turrets) {
    turret.timer -= dt;
    if (turret.timer <= 0) fireTurret(ctx, turret);
  }
}

export function classAbilityHud(run: RunState) {
  const def =
    run.classId === 'none' ? undefined : CLASS_BY_ID.get(run.classId);
  const state = run.classState;
  const rank = classAbilityRank(run.level);
  if (!def) {
    return {
      classId: run.classId,
      name: '',
      description: '',
      rank: 0,
      ready: false,
      cooldown: 0,
      charges: 0,
      maxCharges: 0,
      refill: 0,
      pending: false,
    };
  }
  const chargesReady =
    state.maxCharges > 0 ? state.charges > 0 : run.time >= state.cooldownUntil;
  return {
    classId: run.classId,
    name: def.name,
    description: def.description,
    rank,
    ready: chargesReady && state.walls.length < engineerWallLimit(run),
    cooldown:
      state.maxCharges > 0
        ? Math.max(0, state.refillAt - run.time)
        : Math.max(0, state.cooldownUntil - run.time),
    charges: state.charges,
    maxCharges: state.maxCharges,
    refill: Math.max(0, state.refillAt - run.time),
    pending: state.engineerStart !== null,
  };
}
