import { RARE_DROP } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import { Random } from '@/core/math/Random';
import { Comp, type Pickup, type Transform } from '@/game/components';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import type { SimContext } from '@/game/context';
import { isInsideWorld } from '@/game/world';

export interface RareDropHudState {
  active: boolean;
  locked: boolean;
  x: number;
  y: number;
  guardX?: number;
  guardY?: number;
  distance: number;
}

/**
 * Rare quarantine cache: one guarded crate, a long cooldown, and a vacuum
 * reward that pulls every XP gem on the map to the player.
 */
export class RareDropDirector {
  private rng = new Random(1);
  private cache: Entity | null = null;
  private guard: Entity | null = null;
  private nextAt: number = RARE_DROP.firstAt;

  reset(seed: number): void {
    this.rng = new Random(seed ^ 0x51ed270b);
    this.cache = null;
    this.guard = null;
    this.nextAt = RARE_DROP.firstAt;
  }

  update(ctx: SimContext): void {
    const { world, run } = ctx;

    if (this.cache !== null) {
      if (!world.isActive(this.cache)) {
        this.cache = null;
        this.guard = null;
        this.nextAt = run.time + this.interval();
        return;
      }

      if (this.guard !== null && !world.isActive(this.guard)) {
        this.guard = null;
        const pickup = world.get<Pickup>(this.cache, Comp.Pickup);
        if (pickup) pickup.locked = false;
        const transform = world.get<Transform>(this.cache, Comp.Transform);
        if (transform) {
          ctx.effects.shockwave(
            transform.x,
            transform.y,
            160,
            '#d8a544',
            0.6,
            4,
          );
          ctx.events.emit({
            type: 'rareDropReady',
            x: transform.x,
            y: transform.y,
            message: 'Кейс вскрыт! Забери опыт.',
          });
        }
      }
      return;
    }

    if (run.time < this.nextAt) return;
    if (ctx.bosses.hud(run.time).active) {
      this.nextAt = run.time + 20;
      return;
    }
    if (this.countXp(ctx) < RARE_DROP.minXpOnGround) {
      this.nextAt = run.time + RARE_DROP.retryDelay;
      return;
    }

    this.spawn(ctx);
  }

  collect(ctx: SimContext): void {
    if (this.cache === null) return;
    const transform = ctx.world.get<Transform>(this.cache, Comp.Transform);
    const x = transform?.x ?? 0;
    const y = transform?.y ?? 0;

    this.cache = null;
    this.guard = null;
    ctx.run.xpVacuumUntil = ctx.run.time + RARE_DROP.vacuumDuration;
    this.nextAt = ctx.run.time + this.interval();
    if (!ctx.run.codex.rareDrops?.includes('quarantine_cache')) {
      ctx.run.codex.rareDrops = [
        ...(ctx.run.codex.rareDrops ?? []),
        'quarantine_cache',
      ];
      ctx.run.codexDirty = true;
    }

    ctx.effects.shockwave(x, y, 280, '#d8a544', 0.8, 6);
    ctx.effects.text(x, y - 40, 'ОПЫТ ПРИТЯНУТ', '#d8a544', 18);
    ctx.events.emit({
      type: 'rareDropCollected',
      x,
      y,
      message: 'Опыт притянут!',
    });
  }

  hud(ctx: SimContext): RareDropHudState | null {
    if (this.cache === null || !ctx.world.isActive(this.cache)) return null;
    const transform = ctx.world.get<Transform>(this.cache, Comp.Transform);
    if (!transform) return null;

    const pickup = ctx.world.get<Pickup>(this.cache, Comp.Pickup);
    const player = ctx.world.get<Transform>(ctx.run.player, Comp.Transform);
    const guardTransform =
      this.guard !== null && ctx.world.isActive(this.guard)
        ? ctx.world.get<Transform>(this.guard, Comp.Transform)
        : null;
    const distance = player
      ? Math.hypot(transform.x - player.x, transform.y - player.y)
      : 0;

    return {
      active: true,
      locked: pickup?.locked !== false,
      x: transform.x,
      y: transform.y,
      guardX: guardTransform?.x,
      guardY: guardTransform?.y,
      distance,
    };
  }

  get cacheEntity(): Entity | null {
    return this.cache;
  }

  get guardEntity(): Entity | null {
    return this.guard;
  }

  get nextSpawnAt(): number {
    return this.nextAt;
  }

  private interval(): number {
    return this.rng.range(RARE_DROP.minInterval, RARE_DROP.maxInterval);
  }

  private countXp(ctx: SimContext): number {
    let count = 0;
    for (const entity of ctx.world.query(Comp.Pickup)) {
      const pickup = ctx.world.get<Pickup>(entity, Comp.Pickup);
      if (pickup?.kind === 'xp') count += 1;
    }
    return count;
  }

  private spawn(ctx: SimContext): void {
    const { world, run, city, factory } = ctx;
    const player = world.get<Transform>(run.player, Comp.Transform);
    if (!player) return;

    city.ensureAround(player.x, player.y, 1500);

    let x = player.x + RARE_DROP.spawnMin;
    let y = player.y;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = this.rng.angle();
      const distance = this.rng.range(RARE_DROP.spawnMin, RARE_DROP.spawnMax);
      const candidateX = player.x + Math.cos(angle) * distance;
      const candidateY = player.y + Math.sin(angle) * distance;
      if (
        isInsideWorld(candidateX, candidateY, 40) &&
        !city.overlaps(candidateX, candidateY, RARE_DROP.cacheRadius + 20)
      ) {
        x = candidateX;
        y = candidateY;
        break;
      }
    }

    const cache = factory.createPickup(x, y, 'cache', 0);
    const cachePickup = world.get<Pickup>(cache, Comp.Pickup);
    if (cachePickup) cachePickup.locked = true;

    let guardX = x + RARE_DROP.guardOffset;
    let guardY = y;
    for (const [offsetX, offsetY] of [
      [RARE_DROP.guardOffset, 0],
      [-RARE_DROP.guardOffset, 0],
      [0, RARE_DROP.guardOffset],
      [0, -RARE_DROP.guardOffset],
    ]) {
      if (!city.overlaps(x + offsetX, y + offsetY, 30)) {
        guardX = x + offsetX;
        guardY = y + offsetY;
        break;
      }
    }

    const guardDef = ENEMY_BY_ID.get('brute');
    const guard = guardDef
      ? factory.createEnemy(
          guardDef,
          guardX,
          guardY,
          RARE_DROP.guardHpBase + run.level * RARE_DROP.guardHpPerLevel,
          RARE_DROP.guardDamageMul,
          1,
          true,
        )
      : null;

    this.cache = cache;
    this.guard = guard;

    ctx.effects.shockwave(x, y, 190, '#d8a544', 0.7, 5);
    ctx.events.emit({
      type: 'rareDropSpawn',
      x,
      y,
      message: 'Санитарный кейс на карте! Дойди до метки.',
    });
  }
}
