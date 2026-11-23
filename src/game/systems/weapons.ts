import { PLAYER } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import { Comp, type DamageType, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import {
  WEAPON_BY_ID,
  type WeaponDef,
} from '@/game/content/weapons';

const targetCandidates: Entity[] = [];
const multiTargetScratch: {
  entity: Entity;
  distance: number;
}[] = [];

const KEEP_LEVEL_COUNT = new Set(['shotgun', 'smg', 'flamer']);

const MULTISHOT_SPREAD: Record<string, number> = {
  pistol: 0.14,
  rifle: 0.1,
  crossbow: 0.08,
  hammer: 0.22,
  grenade: 0.3,
  rocket: 0.3,
  mortar: 0.3,
};

function shotCount(
  def: WeaponDef,
  level: number,
  amountBonus: number,
): number {
  if (def.kind === 'beam') return 1;
  let count = def.count;
  if (KEEP_LEVEL_COUNT.has(def.id)) {
    count +=
      def.countPerLevel !== undefined
        ? Math.floor(def.countPerLevel * (level - 1))
        : Math.floor((level - 1) / 2);
  }
  count += def.kind === 'explosive' ? Math.min(amountBonus, 1) : amountBonus;
  return Math.max(1, count);
}

function shotDamageFactor(def: WeaponDef, count: number): number {
  if (count <= 1 || def.kind === 'beam') return 1;
  if (
    def.id === 'shotgun' ||
    def.id === 'smg' ||
    def.id === 'kartech' ||
    def.id === 'shkval' ||
    def.id === 'cluster' ||
    def.id === 'marksman' ||
    def.id === 'duelist' ||
    def.id === 'bombardier'
  ) {
    return 1;
  }
  if (def.id === 'flamer' || def.id === 'peklo') return 0.85;
  return 1 / (1 + 0.45 * (count - 1));
}

function shotSpread(def: WeaponDef, count: number): number {
  if (count <= 1) return def.spread;
  if (def.spread > 0) return def.spread;
  return MULTISHOT_SPREAD[def.id] ?? 0.12;
}

function findNearestEnemies(
  ctx: SimContext,
  x: number,
  y: number,
  range: number,
  limit: number,
): Entity[] {
  const candidates = ctx.spatial.queryInto(x, y, range, targetCandidates);
  multiTargetScratch.length = 0;
  for (const entity of candidates) {
    if (!ctx.world.isActive(entity)) continue;
    const transform = ctx.world.get<Transform>(entity, Comp.Transform);
    if (!transform) continue;
    const dx = transform.x - x;
    const dy = transform.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance > range) continue;
    multiTargetScratch.push({ entity, distance });
  }
  multiTargetScratch.sort((a, b) => a.distance - b.distance);
  return multiTargetScratch
    .slice(0, Math.max(1, limit))
    .map((item) => item.entity);
}

function findNearestEnemy(
  ctx: SimContext,
  x: number,
  y: number,
  range: number,
): Entity | null {
  const candidates = ctx.spatial.queryInto(x, y, range, targetCandidates);
  let best: Entity | null = null;
  let bestDistanceSq = range * range;

  for (const entity of candidates) {
    if (!ctx.world.isActive(entity)) continue;
    const transform = ctx.world.get<Transform>(entity, Comp.Transform);
    if (!transform) continue;
    const dx = transform.x - x;
    const dy = transform.y - y;
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq < bestDistanceSq) {
      bestDistanceSq = distanceSq;
      best = entity;
    }
  }
  return best;
}

/** Fires one mirrored pattern of a random owned weapon in the opposite direction. */
function fireMirroredWeapon(
  ctx: SimContext,
  def: WeaponDef,
  level: number,
  angle: number,
): void {
  const { run, factory, world } = ctx;
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return;

  const count = shotCount(def, level, run.stats.amountBonus);
  const factor = shotDamageFactor(def, count);
  const damage =
    def.damage *
    (1 + 0.25 * (level - 1)) *
    run.stats.damageMul *
    factor;
  const range = def.range + (def.rangePerLevel ?? 0) * (level - 1);
  const speed = def.projectileSpeed;
  const radius = def.radius;
  const spread =
    def.id === 'flamer' ? Math.PI * 1.1 : shotSpread(def, count);
  const damageType: DamageType =
    def.damageType ??
    (def.kind === 'explosive'
      ? 'explosive'
      : def.kind === 'spray'
        ? 'fire'
        : 'bullet');

  if (def.kind === 'beam') {
    const duration =
      (def.beamDuration ?? 0.55) +
      (def.beamDurationPerLevel ?? 0.15) * (level - 1);
    factory.createBeam(
      playerTransform.x,
      playerTransform.y,
      playerTransform.x + Math.cos(angle) * range,
      playerTransform.y + Math.sin(angle) * range,
      Math.max(6, radius * 1.6),
      duration,
      damage,
      def.color,
      def.id,
    );
    return;
  }

  const ttl = (range / speed) * (def.kind === 'explosive' ? 1.4 : 1.2);
  const explosionRadius =
    (def.explosionRadius ?? 0) * (1 + 0.06 * (level - 1));
  const explosionDamage =
    (def.explosionDamage ?? 0) *
    (1 + 0.25 * (level - 1)) *
    run.stats.damageMul *
    factor;

  for (let index = 0; index < count; index += 1) {
    const offset =
      count === 1 ? 0 : (index / (count - 1) - 0.5) * spread;
    const shotAngle = angle + offset;
    factory.createProjectile(
      playerTransform.x + Math.cos(shotAngle) * (PLAYER.radius + 6),
      playerTransform.y + Math.sin(shotAngle) * (PLAYER.radius + 6),
      Math.cos(shotAngle) * speed,
      Math.sin(shotAngle) * speed,
      damage,
      0,
      ttl,
      def.color,
      radius,
      explosionRadius,
      explosionDamage,
      false,
      damageType,
      def.id,
    );
  }
}

function maybeBackfire(ctx: SimContext, angle: number): void {
  const { run, rng } = ctx;
  if (run.stats.backfireChance <= 0 || rng.next() > run.stats.backfireChance) {
    return;
  }
  if (run.weapons.length === 0) return;
  const weapon = run.weapons[rng.int(0, run.weapons.length)];
  if (!weapon) return;
  const def = WEAPON_BY_ID.get(weapon.defId);
  if (!def) return;
  fireMirroredWeapon(ctx, def, weapon.level, angle + Math.PI);
  ctx.events.emit({ type: 'shoot', variant: def.id });
}

/**
 * Auto-firing weapon system. Each WeaponInstance owns its cooldown; targeting
 * depends on the weapon's aim mode (nearest, movement, random, ring or beam).
 */
export function weaponSystem(ctx: SimContext, dt: number): void {
  const { world, run, factory, rng } = ctx;
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return;

  for (const weapon of run.weapons) {
    const def = WEAPON_BY_ID.get(weapon.defId);
    if (!def) continue;

    if (def.aim === 'sequence') {
      const level = weapon.level;
      const range = def.range + (def.rangePerLevel ?? 0) * (level - 1);
      const count = shotCount(def, level, run.stats.amountBonus);
      const damage =
        def.damage *
        (1 + 0.25 * (level - 1)) *
        run.stats.damageMul *
        shotDamageFactor(def, count);
      const pierce =
        def.pierce + run.stats.pierceBonus + Math.floor(level / 4);
      const radius = def.radius;
      const speed = def.projectileSpeed;
      const ttl = (range / speed) * 1.2;
      const damageType: DamageType =
        def.damageType ?? (def.kind === 'spray' ? 'fire' : 'bullet');
      const startDuration = def.sequenceDuration ?? 8;
      const endDuration = def.sequenceDurationMin ?? 4;
      const progress =
        def.maxLevel > 1 ? (level - 1) / (def.maxLevel - 1) : 0;
      const cycleDuration =
        startDuration + (endDuration - startDuration) * progress;
      const interval = cycleDuration / count;

      weapon.sequenceTimer = (weapon.sequenceTimer ?? 0) - dt;
      weapon.sequenceCount = weapon.sequenceCount ?? count;

      let shots = 0;
      while (weapon.sequenceTimer <= 0 && shots < count + 1) {
        if ((weapon.sequenceRemaining ?? 0) <= 0) {
          weapon.sequenceRemaining = count;
          weapon.sequenceCount = count;
          weapon.sequenceIndex = 0;
          weapon.spin = (weapon.spin + 0.35) % (Math.PI * 2);
        }

        const index = weapon.sequenceIndex ?? 0;
        const total = weapon.sequenceCount ?? count;
        const angle = weapon.spin + (index / total) * Math.PI * 2;
        factory.createProjectile(
          playerTransform.x + Math.cos(angle) * (PLAYER.radius + 4),
          playerTransform.y + Math.sin(angle) * (PLAYER.radius + 4),
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          damage,
          pierce,
          ttl,
          def.color,
          radius,
          0,
          0,
          false,
          damageType,
          def.id,
        );

        if (index === 0) maybeBackfire(ctx, angle);

        weapon.sequenceIndex = index + 1;
        weapon.sequenceRemaining = (weapon.sequenceRemaining ?? 1) - 1;
        weapon.sequenceTimer += interval;
        shots += 1;
      }

      if (shots > 0) {
        ctx.events.emit({ type: 'shoot', variant: def.id });
      }
      continue;
    }

    weapon.timer -= dt;
    if (weapon.timer > 0) continue;

    const level = weapon.level;
    const range = def.range + (def.rangePerLevel ?? 0) * (level - 1);
    const count = shotCount(def, level, run.stats.amountBonus);
    const damage =
      def.damage *
      (1 + 0.25 * (level - 1)) *
      run.stats.damageMul *
      shotDamageFactor(def, count);
    const cooldown = Math.max(
      0.1,
      def.baseCooldown * Math.pow(0.93, level - 1) * run.stats.cooldownMul,
    );
    const pierce =
      def.kind === 'explosive'
        ? 0
        : def.pierce + run.stats.pierceBonus + Math.floor(level / 4);
    const radius = def.radius;
    const speed = def.projectileSpeed;
    const spread = shotSpread(def, count);
    const damageType: DamageType =
      def.damageType ??
      (def.kind === 'explosive'
        ? 'explosive'
        : def.kind === 'spray'
          ? 'fire'
          : 'bullet');

    if (def.aim === 'beam') {
      const targets = findNearestEnemies(
        ctx,
        playerTransform.x,
        playerTransform.y,
        range,
        1 + Math.min(2, run.stats.amountBonus),
      );
      const target = targets[0];
      if (!target) {
        weapon.timer = 0.08;
        continue;
      }
      const targetTransform = world.get<Transform>(target, Comp.Transform);
      if (!targetTransform) {
        weapon.timer = 0.08;
        continue;
      }

      const dx = targetTransform.x - playerTransform.x;
      const dy = targetTransform.y - playerTransform.y;
      const targetDistance = Math.hypot(dx, dy) || 1;
      const beamDistance = Math.min(range, Math.max(240, targetDistance));
      const endX = playerTransform.x + (dx / targetDistance) * beamDistance;
      const endY = playerTransform.y + (dy / targetDistance) * beamDistance;
      const angle = Math.atan2(dy, dx);

      const duration =
        (def.beamDuration ?? 0.55) +
        (def.beamDurationPerLevel ?? 0.15) * (level - 1);
      factory.createBeam(
        playerTransform.x,
        playerTransform.y,
        endX,
        endY,
        Math.max(6, radius * 1.6),
        duration,
        damage,
        def.color,
        def.id,
      );
      for (let index = 1; index < targets.length; index += 1) {
        const extra = world.get<Transform>(targets[index], Comp.Transform);
        if (!extra) continue;
        const ex = extra.x - playerTransform.x;
        const ey = extra.y - playerTransform.y;
        const distance = Math.hypot(ex, ey) || 1;
        factory.createBeam(
          playerTransform.x,
          playerTransform.y,
          playerTransform.x + (ex / distance) * Math.min(range, distance),
          playerTransform.y + (ey / distance) * Math.min(range, distance),
          Math.max(6, radius * 1.2),
          duration * 0.8,
          damage * 0.5,
          def.color,
          def.id,
        );
      }
      maybeBackfire(ctx, angle);
      weapon.timer = cooldown;
      ctx.events.emit({ type: 'shoot', variant: def.id });
      continue;
    }

    if (def.aim === 'ring') {
      const spawnRadius = PLAYER.radius + 4;
      for (let i = 0; i < count; i += 1) {
        const angle = weapon.spin + (i / count) * Math.PI * 2;
        factory.createProjectile(
          playerTransform.x + Math.cos(angle) * spawnRadius,
          playerTransform.y + Math.sin(angle) * spawnRadius,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          damage,
          pierce,
          (range / speed) * 1.2,
          def.color,
          radius,
          0,
          0,
          false,
          damageType,
          def.id,
        );
      }
      maybeBackfire(ctx, weapon.spin);
      weapon.spin = (weapon.spin + 0.35) % (Math.PI * 2);
      weapon.timer = cooldown;
      ctx.events.emit({ type: 'shoot', variant: def.id });
      continue;
    }

    let angle: number;
    if (def.aim === 'movement') {
      angle = playerTransform.rot;
    } else if (def.aim === 'random') {
      angle = rng.angle();
    } else {
      const target = findNearestEnemy(
        ctx,
        playerTransform.x,
        playerTransform.y,
        range,
      );
      if (target === null) {
        weapon.timer = 0.08;
        continue;
      }
      const targetTransform = world.get<Transform>(target, Comp.Transform);
      if (!targetTransform) {
        weapon.timer = 0.08;
        continue;
      }
      angle = Math.atan2(
        targetTransform.y - playerTransform.y,
        targetTransform.x - playerTransform.x,
      );
    }

    const ttl = (range / speed) * (def.kind === 'explosive' ? 1.4 : 1.2);
    const explosionRadius =
      (def.explosionRadius ?? 0) * (1 + 0.06 * (level - 1));
    const explosionDamage =
      (def.explosionDamage ?? 0) *
      (1 + 0.25 * (level - 1)) *
      run.stats.damageMul *
      shotDamageFactor(def, count);

    const singleShotJitter =
      count === 1 && def.spread > 0
        ? rng.range(-def.spread / 2, def.spread / 2)
        : 0;

    for (let i = 0; i < count; i += 1) {
      const offset =
        count === 1
          ? singleShotJitter
          : (i / (count - 1) - 0.5) * spread;
      const shotAngle = angle + offset;
      const spawnX =
        playerTransform.x + Math.cos(shotAngle) * (PLAYER.radius + 6);
      const spawnY =
        playerTransform.y + Math.sin(shotAngle) * (PLAYER.radius + 6);
      factory.createProjectile(
        spawnX,
        spawnY,
        Math.cos(shotAngle) * speed,
        Math.sin(shotAngle) * speed,
        damage,
        pierce,
        ttl,
        def.color,
        radius,
        explosionRadius,
        explosionDamage,
        false,
        damageType,
        def.id,
      );
    }

    maybeBackfire(ctx, angle);
    weapon.timer = cooldown;
    ctx.events.emit({ type: 'shoot', variant: def.id });
  }
}
