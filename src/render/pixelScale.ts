/**
 * Low-resolution world rendering. The world is drawn into a buffer where one
 * pixel covers WORLD_PIXEL_CSS CSS pixels, then upscaled with smoothing off;
 * the DOM HUD stays sharp. Camera positions snap to the buffer grid so a
 * smoothly following camera does not make the pixel edges shimmer.
 */
export const WORLD_PIXEL_CSS = 2;

export function bufferSize(
  cssWidth: number,
  cssHeight: number,
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round(cssWidth / WORLD_PIXEL_CSS)),
    height: Math.max(1, Math.round(cssHeight / WORLD_PIXEL_CSS)),
  };
}

/** Buffer pixels per world unit. Camera zoom is one world-unit scale. */
export function worldScale(zoom: number): number {
  return zoom / WORLD_PIXEL_CSS;
}

/** Snaps a world coordinate to the buffer pixel grid. */
export function snapToPixel(value: number, unitsPerPixel: number): number {
  if (!Number.isFinite(unitsPerPixel) || unitsPerPixel <= 0) return value;
  return Math.round(value / unitsPerPixel) * unitsPerPixel;
}
