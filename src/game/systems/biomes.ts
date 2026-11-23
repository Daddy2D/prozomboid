import type { Building, Rect } from '@/game/city/City';
import {
  Comp,
  type Collider,
  type Transform,
} from '@/game/components';
import type { SimContext } from '@/game/context';
import { damagePlayer } from './combat';

const buildingScratch: Building[] = [];

function circleRect(
  x: number,
  y: number,
  radius: number,
  rect: Rect,
): boolean {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  const dx = x - nearestX;
  const dy = y - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

const AURA_RADIUS = 230;
const WIRE_DAMAGE = 5;

/**
 * Biome-specific environmental effects that are easier to express as a per-tick
 * check than as city collision:
 * - cemetery: church grace aura;
 * - quarantine: barbed wire hurts and halves the player's speed.
 */
export function biomeEffectSystem(ctx: SimContext): void {
  const { run, world, city } = ctx;
  const transform = world.get<Transform>(run.player, Comp.Transform);
  if (!transform) return;

  const wasAura = run.cemeteryAura;
  let nearChurch = false;

  if (run.biome === 'cemetery') {
    const buildings = city.queryBuildingsInto(
      transform.x,
      transform.y,
      AURA_RADIUS,
      buildingScratch,
    );
    for (const building of buildings) {
      if (building.kind !== 'chapel') continue;
      for (const rect of building.rects) {
        if (circleRect(transform.x, transform.y, AURA_RADIUS, rect)) {
          nearChurch = true;
          break;
        }
      }
      if (nearChurch) break;
    }
  }

  run.cemeteryAura = nearChurch;
  if (nearChurch && !wasAura) {
    ctx.events.emit({
      type: 'auraGained',
      message: 'Аура благодати: +10% урона и регенерация.',
    });
    ctx.effects.shockwave(
      transform.x,
      transform.y,
      90,
      '#d8b56a',
      0.45,
      3,
    );
  }

  const collider = world.get<Collider>(run.player, Comp.Collider);
  const radius = collider?.radius ?? 14;
  if (!city.overlapsWire(transform.x, transform.y, radius)) return;

  run.slowUntil = Math.max(run.slowUntil, run.time + 0.2);
  run.slowFactor = 0.5;
  damagePlayer(ctx, WIRE_DAMAGE);
  ctx.effects.hit(transform.x, transform.y, '#d8c98a', 2);
}
