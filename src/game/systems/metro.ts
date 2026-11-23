import { CITY } from '@/app/config';
import type { Entity } from '@/core/ecs/World';
import { Random } from '@/core/math/Random';
import {
  Comp,
  type Collider,
  type Transform,
} from '@/game/components';
import type { SimContext } from '@/game/context';

export type MetroTrainPhase = 'idle' | 'warning' | 'active';
export type MetroAxis = 'horizontal' | 'vertical';
export type MetroDirection =
  | 'left-right'
  | 'right-left'
  | 'top-bottom'
  | 'bottom-top';

export interface MetroSnapshot {
  phase: MetroTrainPhase;
  axis: MetroAxis;
  direction: MetroDirection;
  /** Y for horizontal trains, X for vertical trains. */
  track: number;
  x: number;
  y: number;
  length: number;
  width: number;
  warningProgress: number;
}

const TRAIN_LENGTH = 1300;
const TRAIN_WIDTH = 74;
const TRAIN_SPEED = 980;
const WARNING_TIME = 4;
const SPAWN_MARGIN = 1900;
const FIRST_TRAIN_DELAY = 18;

const DIRECTION_RU: Record<MetroDirection, string> = {
  'left-right': 'слева направо',
  'right-left': 'справа налево',
  'top-bottom': 'сверху вниз',
  'bottom-top': 'снизу вверх',
};

interface TrainRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const enemyScratch: Entity[] = [];

function circleRect(
  x: number,
  y: number,
  radius: number,
  rect: TrainRect,
): boolean {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

/**
 * Metro-only hazard: a long train periodically passes along the nearest road.
 * It warns the player first, shoves actors out of its lane and blocks shots.
 */
export class MetroDirector {
  private rng = new Random(1);
  private phase: MetroTrainPhase = 'idle';
  private nextAt = FIRST_TRAIN_DELAY;
  private warningUntil = 0;
  private axis: MetroAxis = 'horizontal';
  private direction: MetroDirection = 'left-right';
  private track = 0;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private ttl = 0;
  private warningProgress = 0;

  reset(seed: number, now = 0): void {
    this.rng = new Random(seed ^ 0x2c1b3c6d);
    this.phase = 'idle';
    this.nextAt = now + FIRST_TRAIN_DELAY;
    this.warningUntil = 0;
    this.x = 0;
    this.y = 0;
    this.ttl = 0;
    this.warningProgress = 0;
  }

  get snapshot(): MetroSnapshot {
    return {
      phase: this.phase,
      axis: this.axis,
      direction: this.direction,
      track: this.track,
      x: this.x,
      y: this.y,
      length: TRAIN_LENGTH,
      width: TRAIN_WIDTH,
      warningProgress: this.warningProgress,
    };
  }

  update(ctx: SimContext, dt: number): void {
    const { run } = ctx;

    if (this.phase === 'idle') {
      if (run.biome !== 'metro') {
        // Entering the metro gives the player a grace period before the first
        // warning.
        this.nextAt = Math.max(this.nextAt, run.time + FIRST_TRAIN_DELAY);
        return;
      }
      if (run.time < this.nextAt) return;
      this.beginWarning(ctx);
      return;
    }

    if (this.phase === 'warning') {
      if (run.biome !== 'metro') {
        this.phase = 'idle';
        this.nextAt = run.time + 18;
        this.warningProgress = 0;
        return;
      }

      this.warningProgress = Math.max(
        0,
        Math.min(1, 1 - (this.warningUntil - run.time) / WARNING_TIME),
      );
      if (run.time >= this.warningUntil) this.launch(ctx);
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.ttl -= dt;
    this.pushActors(ctx);

    if (this.ttl <= 0) {
      this.phase = 'idle';
      this.warningProgress = 0;
      this.nextAt = run.time + this.rng.range(45, 75);
    }
  }

  /** Projectiles are stopped by the train body. */
  blocksProjectile(x: number, y: number, radius: number): boolean {
    return (
      this.phase === 'active' &&
      circleRect(x, y, radius, this.bounds())
    );
  }

  private beginWarning(ctx: SimContext): void {
    const transform = ctx.world.get<Transform>(
      ctx.run.player,
      Comp.Transform,
    );
    if (!transform) return;

    this.axis = this.rng.chance(0.65) ? 'horizontal' : 'vertical';
    if (this.axis === 'horizontal') {
      this.direction = this.rng.chance(0.5) ? 'left-right' : 'right-left';
      this.track = this.nearestRoad(transform.y);
    } else {
      this.direction = this.rng.chance(0.5) ? 'top-bottom' : 'bottom-top';
      this.track = this.nearestRoad(transform.x);
    }

    this.phase = 'warning';
    this.warningProgress = 0;
    this.warningUntil = ctx.run.time + WARNING_TIME;

    ctx.events.emit({
      type: 'metroWarning',
      variant: this.direction,
      message: `Поезд метро: ${DIRECTION_RU[this.direction]}!`,
    });
  }

  private launch(ctx: SimContext): void {
    const transform = ctx.world.get<Transform>(
      ctx.run.player,
      Comp.Transform,
    );
    if (!transform) return;

    this.phase = 'active';
    this.warningProgress = 1;
    this.x = transform.x;
    this.y = transform.y;

    if (this.axis === 'horizontal') {
      this.y = this.track;
      this.vx =
        this.direction === 'left-right' ? TRAIN_SPEED : -TRAIN_SPEED;
      this.vy = 0;
      this.x =
        transform.x +
        (this.direction === 'left-right' ? -SPAWN_MARGIN : SPAWN_MARGIN);
    } else {
      this.x = this.track;
      this.vy =
        this.direction === 'top-bottom' ? TRAIN_SPEED : -TRAIN_SPEED;
      this.vx = 0;
      this.y =
        transform.y +
        (this.direction === 'top-bottom' ? -SPAWN_MARGIN : SPAWN_MARGIN);
    }

    this.ttl = (SPAWN_MARGIN * 2 + TRAIN_LENGTH) / TRAIN_SPEED + 1.2;
  }

  private nearestRoad(value: number): number {
    return Math.round((value - CITY.road / 2) / CITY.cell) * CITY.cell +
      CITY.road / 2;
  }

  private bounds(): TrainRect {
    const halfLength = TRAIN_LENGTH / 2;
    const halfWidth = TRAIN_WIDTH / 2;
    if (this.axis === 'horizontal') {
      return {
        x: this.x - halfLength,
        y: this.y - halfWidth,
        w: TRAIN_LENGTH,
        h: TRAIN_WIDTH,
      };
    }
    return {
      x: this.x - halfWidth,
      y: this.y - halfLength,
      w: TRAIN_WIDTH,
      h: TRAIN_LENGTH,
    };
  }

  private pushActors(ctx: SimContext): void {
    const bounds = this.bounds();

    const playerTransform = ctx.world.get<Transform>(
      ctx.run.player,
      Comp.Transform,
    );
    const playerCollider = ctx.world.get<Collider>(
      ctx.run.player,
      Comp.Collider,
    );
    if (
      playerTransform &&
      playerCollider &&
      circleRect(
        playerTransform.x,
        playerTransform.y,
        playerCollider.radius,
        bounds,
      )
    ) {
      this.push(ctx, playerTransform, playerCollider.radius, true);
    }

    const enemies = ctx.world.queryInto(
      Comp.EnemyTag | Comp.Transform | Comp.Collider,
      enemyScratch,
    );
    for (const entity of enemies) {
      // Bosses keep their own arena logic; the train shoves regular zombies.
      if (ctx.world.has(entity, Comp.BossTag)) continue;
      const transform = ctx.world.get<Transform>(entity, Comp.Transform);
      const collider = ctx.world.get<Collider>(entity, Comp.Collider);
      if (!transform || !collider) continue;
      if (!circleRect(transform.x, transform.y, collider.radius, bounds)) {
        continue;
      }
      this.push(ctx, transform, collider.radius, false);
    }
  }

  private push(
    ctx: SimContext,
    transform: Transform,
    radius: number,
    isPlayer: boolean,
  ): void {
    if (this.axis === 'horizontal') {
      const side = transform.y >= this.y ? 1 : -1;
      const target = this.y + side * (TRAIN_WIDTH / 2 + radius + 4);
      transform.y = target;
      transform.py = target;
    } else {
      const side = transform.x >= this.x ? 1 : -1;
      const target = this.x + side * (TRAIN_WIDTH / 2 + radius + 4);
      transform.x = target;
      transform.px = target;
    }

    if (isPlayer) {
      ctx.run.shake = Math.max(ctx.run.shake, 0.55);
      ctx.effects.hit(transform.x, transform.y, '#aebfc0', 8);
    }
  }
}
