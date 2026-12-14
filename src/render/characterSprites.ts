/**
 * Character sprites drawn in Aseprite (art/aseprite) and exported to
 * public/sprites. Visual only: if a sheet is missing the renderer keeps its
 * vector fallback.
 */

interface FrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SheetFrame {
  frame: FrameRect;
  duration: number;
}

interface Sheet {
  image: HTMLImageElement;
  frames: SheetFrame[];
  tags: Map<string, { from: number; to: number }>;
}

export interface DrawOptions {
  tint?: string;
  tintEye?: string;
  tag?: string;
  flip?: boolean;
}

/** Base colours of the zombie sheet that get remapped per enemy type. */
const ZOMBIE_BODY = '#5a6b57';
const ZOMBIE_SHADE = '#3f4d40';
const BOSS_BODY = '#7a6a55';
const BOSS_SHADE = '#54493b';
const BOSS_EYE = '#f26a2e';

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full =
    value.length === 3
      ? value
          .split('')
          .map((part) => part + part)
          .join('')
      : value;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function shadeColor(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const to = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value * factor)))
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Frame index for an animation whose frames have their own durations. */
export function frameAt(
  time: number,
  durations: number[],
  count: number,
): number {
  if (count <= 1 || durations.length === 0) return 0;
  const cycle = durations.reduce((sum, value) => sum + Math.max(1, value), 0);
  const ms = ((time * 1000) % cycle + cycle) % cycle;
  let acc = 0;
  for (let index = 0; index < durations.length; index += 1) {
    acc += Math.max(1, durations[index]);
    if (ms < acc) return index % count;
  }
  return count - 1;
}

class CharacterSprites {
  private readonly sheets = new Map<string, Sheet>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly recolored = new Map<string, Map<string, HTMLCanvasElement>>();

  preload(ids: readonly string[]): void {
    for (const id of ids) void this.load(id);
  }

  ready(id: string): boolean {
    return this.sheets.has(id);
  }

  /**
   * Draws the character with its feet at feetY, scaled to worldSize pixels.
   * Returns false while the sheet is loading so callers can use a fallback.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    id: string,
    x: number,
    feetY: number,
    worldSize: number,
    time: number,
    options: DrawOptions = {},
  ): boolean {
    const sheet = this.sheets.get(id);
    if (!sheet) return false;
    const image = options.tint
      ? this.tint(id, sheet, options.tint, options.tintEye)
      : sheet.image;

    const tag = options.tag ? sheet.tags.get(options.tag) : undefined;
    const from = tag?.from ?? 0;
    const to = tag?.to ?? sheet.frames.length - 1;
    const slice = sheet.frames.slice(from, to + 1);
    if (slice.length === 0) return false;
    const durations = slice.map((frame) => frame.duration || 100);
    const index = frameAt(time, durations, slice.length);
    const frame = slice[index].frame;
    const scale = worldSize / frame.h;
    const width = frame.w * scale;
    const height = frame.h * scale;

    const smoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.translate(Math.round(x), 0);
    if (options.flip) ctx.scale(-1, 1);
    ctx.drawImage(
      image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      -Math.round(width / 2),
      Math.round(feetY - height),
      Math.round(width),
      Math.round(height),
    );
    ctx.restore();
    ctx.imageSmoothingEnabled = smoothing;
    return true;
  }

  /** Recolours body, shade and eyes once per enemy or boss colour. */
  private tint(
    id: string,
    sheet: Sheet,
    color: string,
    eye?: string,
  ): CanvasImageSource {
    if (id === 'player') return sheet.image;
    const bodyHex = id === 'boss' ? BOSS_BODY : ZOMBIE_BODY;
    const shadeHex = id === 'boss' ? BOSS_SHADE : ZOMBIE_SHADE;
    const key = `${color.toLowerCase()}|${(eye ?? '').toLowerCase()}`;
    let cache = this.recolored.get(id);
    if (!cache) {
      cache = new Map();
      this.recolored.set(id, cache);
    }
    const cached = cache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = sheet.image.width;
    canvas.height = sheet.image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return sheet.image;

    ctx.drawImage(sheet.image, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = data.data;
    const body = hexToRgb(color);
    const shade = hexToRgb(shadeColor(color, 0.7));
    const base = hexToRgb(bodyHex);
    const baseShade = hexToRgb(shadeHex);
    const baseEye = hexToRgb(BOSS_EYE);
    const eyeRgb = eye ? hexToRgb(eye) : null;
    const same = (i: number, rgb: number[]) =>
      pixels[i] === rgb[0] && pixels[i + 1] === rgb[1] && pixels[i + 2] === rgb[2];

    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] === 0) continue;
      if (same(i, base)) {
        pixels[i] = body[0];
        pixels[i + 1] = body[1];
        pixels[i + 2] = body[2];
      } else if (same(i, baseShade)) {
        pixels[i] = shade[0];
        pixels[i + 1] = shade[1];
        pixels[i + 2] = shade[2];
      } else if (eyeRgb && id === 'boss' && same(i, baseEye)) {
        pixels[i] = eyeRgb[0];
        pixels[i + 1] = eyeRgb[1];
        pixels[i + 2] = eyeRgb[2];
      }
    }
    ctx.putImageData(data, 0, 0);
    cache.set(key, canvas);
    return canvas;
  }

  private load(id: string): Promise<void> {
    const existing = this.pending.get(id);
    if (existing) return existing;

    const base = import.meta.env.BASE_URL;
    const task = fetch(`${base}sprites/${id}.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`sprite ${id}: ${response.status}`);
        return response.json() as Promise<{
          frames?: SheetFrame[];
          meta?: {
            image?: string;
            frameTags?: Array<{ name?: string; from?: number; to?: number }>;
          };
        }>;
      })
      .then(
        (data) =>
          new Promise<void>((resolve, reject) => {
            if (!data.frames?.length || !data.meta?.image) {
              reject(new Error(`sprite ${id}: bad json`));
              return;
            }
            const image = new Image();
            image.onload = () => {
              const tags = new Map<string, { from: number; to: number }>();
              for (const tag of data.meta?.frameTags ?? []) {
                if (!tag.name) continue;
                tags.set(tag.name, {
                  from: Math.max(0, tag.from ?? 0),
                  to: Math.min((data.frames?.length ?? 1) - 1, tag.to ?? 0),
                });
              }
              this.sheets.set(id, { image, frames: data.frames ?? [], tags });
              resolve();
            };
            image.onerror = () => reject(new Error(`sprite ${id}: image`));
            image.src = `${base}sprites/${data.meta.image}`;
          }),
      )
      .catch(() => {
        // Missing sheets are not fatal: the vector fallback stays.
      });

    this.pending.set(id, task);
    return task;
  }
}

export const characterSprites = new CharacterSprites();
