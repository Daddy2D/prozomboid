/**
 * Repeating 32×32 pixel textures for the city (Aseprite: art/aseprite/tiles).
 * They are transparent overlays: the procedural ground/roof colours stay, the
 * texture adds grain. Missing assets simply leave the flat fills.
 */

const TILE_URL = 'tiles/tiles.json';

type TileName =
  | 'asphalt'
  | 'pavement'
  | 'roof'
  | 'grass'
  | 'curb'
  | 'dash'
  | 'dashV'
  | 'crosswalk'
  | 'crosswalkV'
  | 'brick'
  | 'manhole'
  | 'pothole';

interface TileFrame {
  frame: { x: number; y: number; w: number; h: number };
}

interface TileAtlas {
  image: HTMLImageElement;
  frames: Map<string, TileFrame['frame']>;
}

class TilePatterns {
  private atlas: TileAtlas | null = null;
  private started = false;
  private readonly patterns = new WeakMap<
    CanvasRenderingContext2D,
    Map<string, CanvasPattern>
  >();

  preload(): void {
    if (this.started) return;
    this.started = true;
    if (typeof fetch !== 'function' || typeof Image === 'undefined') return;

    const base = import.meta.env.BASE_URL;
    fetch(`${base}${TILE_URL}`)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<{
          frames?: TileFrame[];
          meta?: {
            image?: string;
            frameTags?: Array<{ name?: string; from?: number }>;
          };
        }>;
      })
      .then(
        (data) =>
          new Promise<void>((resolve, reject) => {
            const tags = data.meta?.frameTags ?? [];
            if (!data.frames?.length || !tags.length || !data.meta?.image) {
              reject(new Error('tiles: bad json'));
              return;
            }
            const image = new Image();
            image.onload = () => {
              const frames = new Map<string, TileFrame['frame']>();
              for (const tag of tags) {
                const frame = data.frames?.[tag.from ?? 0]?.frame;
                if (tag.name && frame) frames.set(tag.name, frame);
              }
              this.atlas = { image, frames };
              resolve();
            };
            image.onerror = () => reject(new Error('tiles: image'));
            image.src = `${base}tiles/${data.meta.image}`;
          }),
      )
      .catch(() => {
        // No textures: the flat city stays.
      });
  }

  /** Fills a world-space rect with a tile pattern; no-op until loaded. */
  overlay(
    ctx: CanvasRenderingContext2D,
    name: TileName,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha = 0.5,
  ): void {
    const pattern = this.patternFor(ctx, name);
    if (!pattern) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pattern;
    ctx.fillRect(x, y, width, height);
    ctx.restore();
  }

  private patternFor(
    ctx: CanvasRenderingContext2D,
    name: TileName,
  ): CanvasPattern | null {
    const atlas = this.atlas;
    const frame = atlas?.frames.get(name);
    if (!atlas || !frame) return null;

    let cache = this.patterns.get(ctx);
    if (!cache) {
      cache = new Map();
      this.patterns.set(ctx, cache);
    }
    const cached = cache.get(name);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = frame.w;
    canvas.height = frame.h;
    const paint = canvas.getContext('2d');
    if (!paint) return null;
    paint.drawImage(
      atlas.image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      0,
      0,
      frame.w,
      frame.h,
    );
    const pattern = ctx.createPattern(canvas, 'repeat');
    if (!pattern) return null;
    cache.set(name, pattern);
    return pattern;
  }
}

export const tilePatterns = new TilePatterns();
