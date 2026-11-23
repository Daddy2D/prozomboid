import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type Beam,
  type Collider,
  type Transform,
} from '@/game/components';
import type { SimContext } from '@/game/context';
import { damageEnemy } from './combat';

const beamScratch: Entity[] = [];
const candidates: Entity[] = [];

/**
 * Persistent laser beams. The endpoint is fixed at the moment of the shot, so
 * enemies walking through the beam keep taking damage until it expires.
 */
export function beamSystem(ctx: SimContext, dt: number): void {
  const { world, spatial } = ctx;
  const beams = world.queryInto(Comp.Beam, beamScratch);

  for (const beamEntity of beams) {
    const beam = world.get<Beam>(beamEntity, Comp.Beam);
    if (!beam) continue;

    beam.ttl -= dt;
    if (beam.ttl <= 0) {
      world.destroy(beamEntity);
      continue;
    }

    const centerX = (beam.x1 + beam.x2) / 2;
    const centerY = (beam.y1 + beam.y2) / 2;
    const length = Math.hypot(beam.x2 - beam.x1, beam.y2 - beam.y1);
    spatial.queryInto(centerX, centerY, length / 2 + beam.width + 50, candidates);

    for (const enemy of candidates) {
      if (!world.isActive(enemy) || !world.has(enemy, Comp.EnemyTag)) continue;
      const transform = world.get<Transform>(enemy, Comp.Transform);
      const collider = world.get<Collider>(enemy, Comp.Collider);
      if (!transform || !collider) continue;

      const distance = pointSegmentDistance(
        transform.x,
        transform.y,
        beam.x1,
        beam.y1,
        beam.x2,
        beam.y2,
      );
      if (distance > beam.width / 2 + collider.radius) continue;

      damageEnemy(
        ctx,
        enemy,
        beam.dps * dt,
        transform.x,
        transform.y,
        'laser',
        true,
        beam.source,
      );
    }
  }
}

function pointSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lengthSq = vx * vx + vy * vy;
  if (lengthSq <= 0.0001) return Math.hypot(px - x1, py - y1);

  let t = ((px - x1) * vx + (py - y1) * vy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}
