import { PICKUP, PLAYER } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type BossTag,
  type Collider,
  type DamageType,
  type EnemyTag,
  type Health,
  type Projectile,
  type Renderable,
  type Transform,
} from '@/game/components';
import { BOSS_BY_ID } from '@/game/content/bosses';
import type { SimContext } from '@/game/context';

const explosionScratch: Entity[] = [];
const projectileCandidates: Entity[] = [];
const projectileScratch: Entity[] = [];
const contactCandidates: Entity[] = [];

/** Applies damage, handles death, rewards and pickup drops. */
export function damageEnemy(
  ctx: SimContext,
  entity: Entity,
  amount: number,
  hitX: number,
  hitY: number,
  damageType: DamageType = 'ability',
  quiet = false,
  source?: string,
): boolean {
  const { world, run, factory, effects, rng } = ctx;
  const health = world.get<Health>(entity, Comp.Health);
  if (!health || health.hp <= 0 || !world.isActive(entity)) return false;

  const tag = world.get<EnemyTag>(entity, Comp.EnemyTag);
  const bossTag = world.get<BossTag>(entity, Comp.BossTag);

  if (tag && run.time < tag.invulnUntil) {
    if (!quiet) effects.hit(hitX, hitY, '#e6ddc4', 2);
    return false;
  }

  if (
    tag?.ability === 'bulletImmune' &&
    (damageType === 'bullet' || damageType === 'ability')
  ) {
    if (!quiet) effects.hit(hitX, hitY, '#aebfc0', 2);
    return false;
  }

  let damage = amount * (run.cemeteryAura ? 1.1 : 1);
  if (tag && tag.armor > 0 && damageType !== 'laser') {
    damage = Math.max(1, damage - tag.armor);
  }

  health.hp -= damage;
  run.damageDealt += damage;
  if (source) {
    run.damageByWeapon[source] = (run.damageByWeapon[source] ?? 0) + damage;
  }
  if (tag) tag.flash = 0.1;

  if (!quiet) {
    effects.damageNumber(
      hitX,
      hitY - 8,
      Math.max(1, Math.round(damage)),
      '#e6ddc4',
      12,
      entity,
    );
    ctx.events.emit({ type: 'hit', x: hitX, y: hitY });
  }

  if (bossTag && !bossTag.noticed) {
    bossTag.noticed = true;
    ctx.events.emit({
      type: 'bossAggro',
      variant: bossTag.defId,
      x: hitX,
      y: hitY,
    });
  }

  if (
    bossTag &&
    !bossTag.enraged &&
    health.hp > 0 &&
    health.hp <= health.maxHp * bossTag.enrageAt
  ) {
    bossTag.enraged = true;
    bossTag.nextAbilityAt = Math.min(bossTag.nextAbilityAt, ctx.run.time + 0.25);
    const name = BOSS_BY_ID.get(bossTag.defId)?.name ?? 'Босс';
    ctx.events.emit({
      type: 'bossEnrage',
      variant: bossTag.defId,
      x: hitX,
      y: hitY,
      message: `${name} в ярости!`,
    });
    effects.text(hitX, hitY - 44, 'ЯРОСТЬ', '#ff5a3c', 18);
    effects.shockwave(hitX, hitY, 90, '#ff5a3c', 0.4, 3);
  }

  if (health.hp > 0) return false;

  health.hp = 0;
  const transform = world.get<Transform>(entity, Comp.Transform);
  const renderable = world.get<Renderable>(entity, Comp.Renderable);

  if (transform) {
    effects.death(
      transform.x,
      transform.y,
      renderable?.color ?? '#b3261e',
      bossTag ? 42 : 12,
    );
    factory.createPickup(transform.x, transform.y, 'xp', tag?.xp ?? 1);

    if (bossTag) {
      // Bosses always leave a meaningful heal plus extra XP gems.
      const bonusXp = Math.max(10, Math.round((tag?.xp ?? 10) * 0.5));
      factory.createPickup(transform.x - 24, transform.y, 'xp', bonusXp);
      factory.createPickup(transform.x + 24, transform.y, 'xp', bonusXp);
      factory.createPickup(transform.x, transform.y - 20, 'health', 0.35);
      factory.createPickup(transform.x, transform.y + 20, 'health', 0.35);
      run.shake = Math.max(run.shake, 1);
    } else if (rng.chance(PICKUP.healthChance)) {
      factory.createPickup(
        transform.x + rng.range(-10, 10),
        transform.y + rng.range(-10, 10),
        'health',
        PICKUP.healthAmount,
      );
    }

    if (tag?.behavior === 'bomber') {
      effects.death(transform.x, transform.y, '#e0a24a', 26);
      effects.shockwave(
        transform.x,
        transform.y,
        tag.explodeRadius,
        '#e0a24a',
        0.4,
        4,
      );
      ctx.events.emit({ type: 'explosion', x: transform.x, y: transform.y });
      damagePlayerArea(ctx, transform.x, transform.y, tag.explodeRadius, tag.explodeDamage);
    }

    ctx.events.emit({ type: 'kill', x: transform.x, y: transform.y });
  }

  run.kills += 1;
  if (tag) {
    run.addKill(tag.defId);
    run.recordEnemyKill(tag.defId);
    if (run.weather === 'fog') run.fogKills += 1;
    if (bossTag && run.dayPhase === 'night') run.nightBossKills += 1;
  }
  if (bossTag) {
    ctx.bosses.onBossKilled(ctx, entity, bossTag);
    world.destroy(entity);
  } else {
    ctx.pools.releaseEnemy(entity);
  }
  return true;
}

export function damagePlayer(
  ctx: SimContext,
  amount: number,
  ranged = false,
): void {
  const { world, run, effects } = ctx;
  if (run.devInvincible) return;
  if (run.time < run.playerInvulnUntil) return;

  const health = world.get<Health>(run.player, Comp.Health);
  if (!health || health.hp <= 0) return;

  const resisted = ranged
    ? amount * (1 - run.stats.projectileResist)
    : amount;
  const damage = Math.max(1, resisted - run.stats.armor);
  health.hp = Math.max(0, health.hp - damage);
  run.damageTaken += damage;
  run.playerInvulnUntil = run.time + PLAYER.contactInvuln;
  run.hitFlash = 1;
  run.shake = 0.6;
  ctx.events.emit({ type: 'hurt' });

  const transform = world.get<Transform>(run.player, Comp.Transform);
  if (transform) {
    effects.damageText(
      transform.x,
      transform.y - 28,
      `-${Math.round(damage)}`,
      '#b3261e',
      16,
    );
    effects.hit(transform.x, transform.y, '#b3261e', 6);
    if (health.hp <= 0) effects.death(transform.x, transform.y, '#e6ddc4', 30);
  }
}

/** Boss telegraphs and death explosions use this to damage the player. */
export function damagePlayerArea(
  ctx: SimContext,
  x: number,
  y: number,
  radius: number,
  damage: number,
): void {
  if (radius <= 0 || damage <= 0) return;
  const { world, run } = ctx;
  const transform = world.get<Transform>(run.player, Comp.Transform);
  const collider = world.get<Collider>(run.player, Comp.Collider);
  if (!transform || !collider) return;

  const dx = transform.x - x;
  const dy = transform.y - y;
  const reach = radius + collider.radius;
  if (dx * dx + dy * dy <= reach * reach) damagePlayer(ctx, damage);
}

/** Area damage used by explosive projectiles and boss shockwaves. */
export function explode(
  ctx: SimContext,
  x: number,
  y: number,
  radius: number,
  damage: number,
  color: string,
  source?: string,
  hostile = false,
): void {
  if (radius <= 0 || damage <= 0) return;

  const { world, effects } = ctx;
  effects.death(x, y, color, Math.min(34, 12 + Math.floor(radius / 8)));
  effects.hit(x, y, '#fff1c9', 8);
  effects.shockwave(x, y, radius, color, 0.45, 4);
  ctx.events.emit({ type: 'explosion', x, y });

  if (hostile) {
    damagePlayerArea(ctx, x, y, radius, damage);
    return;
  }

  const candidates = ctx.spatial.queryInto(x, y, radius, explosionScratch);
  for (const enemy of candidates) {
    if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;
    const transform = world.get<Transform>(enemy, Comp.Transform);
    const collider = world.get<Collider>(enemy, Comp.Collider);
    if (!transform || !collider) continue;

    const dx = transform.x - x;
    const dy = transform.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance > radius + collider.radius) continue;

    const falloff = 1 - 0.45 * Math.min(1, distance / Math.max(1, radius));
    damageEnemy(
      ctx,
      enemy,
      damage * falloff,
      transform.x,
      transform.y,
      'explosive',
      false,
      source,
    );
  }
}

function explodeProjectile(
  ctx: SimContext,
  entity: Entity,
  projectile: Projectile,
  x: number,
  y: number,
): void {
  explode(
    ctx,
    x,
    y,
    projectile.explosionRadius,
    projectile.explosionDamage,
    projectile.color,
    projectile.source,
    projectile.hostile,
  );
  ctx.pools.releaseProjectile(entity);
}

/** Broadphase + precise circle test between projectiles and enemies/player. */
export function projectileCollisionSystem(ctx: SimContext): void {
  const { world, spatial, city, pools, effects, metro } = ctx;
  const projectiles = world.queryInto(Comp.Projectile | Comp.Transform, projectileScratch);

  for (const projectileEntity of projectiles) {
    const projectile = world.get<Projectile>(projectileEntity, Comp.Projectile);
    const transform = world.get<Transform>(projectileEntity, Comp.Transform);
    if (!projectile || !transform) continue;

    const projectileRadius = world.get<Collider>(projectileEntity, Comp.Collider)?.radius ?? 4;

    if (metro.blocksProjectile(transform.x, transform.y, projectileRadius)) {
      effects.hit(transform.x, transform.y, '#aebfc0', 3);
      ctx.events.emit({ type: 'wall', x: transform.x, y: transform.y });
      pools.releaseProjectile(projectileEntity);
      continue;
    }

    if (city.overlaps(transform.x, transform.y, projectileRadius, 'projectile')) {
      if (projectile.explosionRadius > 0) {
        explodeProjectile(ctx, projectileEntity, projectile, transform.x, transform.y);
      } else {
        effects.hit(transform.x, transform.y, '#c8c2a0', 3);
        ctx.events.emit({ type: 'wall', x: transform.x, y: transform.y });
        pools.releaseProjectile(projectileEntity);
      }
      continue;
    }

    if (projectile.hostile) {
      const playerEntity = ctx.run.player;
      const playerTransform = world.get<Transform>(playerEntity, Comp.Transform);
      const playerCollider = world.get<Collider>(playerEntity, Comp.Collider);
      if (playerTransform && playerCollider) {
        const dx = transform.x - playerTransform.x;
        const dy = transform.y - playerTransform.y;
        const hitDistance = projectileRadius + playerCollider.radius;
        if (dx * dx + dy * dy <= hitDistance * hitDistance) {
          if (projectile.explosionRadius > 0) {
            explodeProjectile(
              ctx,
              projectileEntity,
              projectile,
              transform.x,
              transform.y,
            );
          } else {
            damagePlayer(ctx, projectile.damage, true);
            effects.hit(transform.x, transform.y, projectile.color, 5);
            pools.releaseProjectile(projectileEntity);
          }
        }
      }
      continue;
    }

    spatial.queryInto(transform.x, transform.y, projectileRadius + 40, projectileCandidates);

    for (const enemy of projectileCandidates) {
      if (projectile.hit.has(enemy)) continue;
      if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;

      const enemyTransform = world.get<Transform>(enemy, Comp.Transform);
      const enemyCollider = world.get<Collider>(enemy, Comp.Collider);
      if (!enemyTransform || !enemyCollider) continue;

      const dx = transform.x - enemyTransform.x;
      const dy = transform.y - enemyTransform.y;
      const hitDistance = projectileRadius + enemyCollider.radius;
      if (dx * dx + dy * dy > hitDistance * hitDistance) continue;

      if (projectile.explosionRadius > 0) {
        explodeProjectile(
          ctx,
          projectileEntity,
          projectile,
          enemyTransform.x,
          enemyTransform.y,
        );
        break;
      }

      projectile.hit.add(enemy);
      damageEnemy(
        ctx,
        enemy,
        projectile.damage,
        enemyTransform.x,
        enemyTransform.y,
        projectile.damageType,
        false,
        projectile.source,
      );
      effects.hit(enemyTransform.x, enemyTransform.y, projectile.color, 3);

      projectile.pierce -= 1;
      if (projectile.pierce < 0) {
        pools.releaseProjectile(projectileEntity);
        break;
      }
    }
  }
}

/** Zombies deal contact damage on their own cadence. */
export function contactDamageSystem(ctx: SimContext): void {
  const { world, run, spatial } = ctx;
  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  const playerCollider = world.get<Collider>(run.player, Comp.Collider);
  if (!playerTransform || !playerCollider) return;
  if (run.time < run.playerInvulnUntil) return;

  spatial.queryInto(playerTransform.x, playerTransform.y, playerCollider.radius + 48, contactCandidates);

  for (const enemy of contactCandidates) {
    if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;
    const transform = world.get<Transform>(enemy, Comp.Transform);
    const collider = world.get<Collider>(enemy, Comp.Collider);
    const tag = world.get<EnemyTag>(enemy, Comp.EnemyTag);
    if (!transform || !collider || !tag) continue;

    const dx = transform.x - playerTransform.x;
    const dy = transform.y - playerTransform.y;
    const hitDistance = collider.radius + playerCollider.radius;
    if (dx * dx + dy * dy > hitDistance * hitDistance) continue;
    if (run.time < tag.nextAttackAt) continue;

    tag.nextAttackAt = run.time + 0.9;
    damagePlayer(ctx, tag.damage);
    break;
  }
}
