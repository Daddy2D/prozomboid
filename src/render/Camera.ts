import { smoothing } from '@/core/math/math';

/** Follow camera with exponential smoothing and screen shake support. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;

  follow(targetX: number, targetY: number, dt: number): void {
    const t = smoothing(9, dt);
    this.x += (targetX - this.x) * t;
    this.y += (targetY - this.y) * t;
  }

  snap(targetX: number, targetY: number): void {
    this.x = targetX;
    this.y = targetY;
  }

  worldToScreen(x: number, y: number, viewWidth: number, viewHeight: number): { x: number; y: number } {
    return {
      x: (x - this.x) * this.zoom + viewWidth / 2,
      y: (y - this.y) * this.zoom + viewHeight / 2,
    };
  }
}
