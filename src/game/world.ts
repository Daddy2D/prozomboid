import { WORLD } from '@/app/config';

export function distanceFromCenter(x: number, y: number): number {
  return Math.hypot(x, y);
}

export function isInsideWorld(x: number, y: number, margin = 0): boolean {
  return distanceFromCenter(x, y) <= WORLD.radius - margin;
}

/** Returns a position clamped to the playable circle. */
export function clampToWorld(
  x: number,
  y: number,
): { x: number; y: number } {
  const distance = distanceFromCenter(x, y);
  if (distance <= WORLD.radius) return { x, y };
  const scale = WORLD.radius / (distance || 1);
  return { x: x * scale, y: y * scale };
}

/** 0 outside the band, 1 at the hard perimeter. */
export function edgeDepthAt(x: number, y: number): number {
  const distance = distanceFromCenter(x, y);
  const start = WORLD.radius - WORLD.edgeWidth;
  if (distance <= start) return 0;
  return Math.min(1, (distance - start) / WORLD.edgeWidth);
}

export function edgeSlowAt(x: number, y: number): number {
  return edgeDepthAt(x, y) > 0 ? WORLD.edgeSlow : 1;
}
