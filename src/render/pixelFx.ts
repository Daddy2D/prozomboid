/**
 * Pixel-art sprite effects exported from pixelfx (MIT). Visual only: never
 * affects gameplay, can be dropped when over budget. Sheets live in public/fx.
 */

interface PixelSheet {
  image: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  frames: number;
  fps: number;
  pivotX: number;
  pivotY: number;
}

interface PixelInstance {
  sheet: PixelSheet;
  x: number;
  y: number;
  age: number;
  scale: number;
  flip: boolean;
}

interface SheetMeta {
  frames?: number;
  fps?: number;
  frameSize?: [number, number];
  pivot?: [number, number];
  columns?: number;
  image?: string;
}

export function frameIndex(age: number, fps: number, frames: number): number {
  if (frames <= 1) return 0;
  return Math.min(frames - 1, Math.max(0, Math.floor(age * fps)));
}

export function sheetRect(
  index: number,
  frameWidth: number,
  frameHeight: number,
  columns: number,
): { sx: number; sy: number } {
  const safeColumns = Math.max(1, columns);
  return {
    sx: (index % safeColumns) * frameWidth,
    sy: Math.floor(index / safeColumns) * frameHeight,
  };
}

export function effectDuration(frames: number, fps: number): number {
  return frames / Math.max(1, fps);
}

/** Per-effect caps: frequent combat effects must not stack into a wall of fire. */
const LIMITS: Readonly<Record<string, number>> = {
  'bullet-impact': 16,
  'collect-burst': 12,
  'cartoon-pow': 4,
  poof: 10,
  'heart-pickup': 6,
};

/** Minimum time between spawns of the same effect, seconds. */
const INTERVAL: Readonly<Record<string, number>> = {
  'bullet-impact': 0.05,
  'collect-burst': 0.08,
  poof: 0.05,
};

export class PixelFx {
  private readonly sheets = new Map<string, PixelSheet>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly lastSpawn = new Map<string, number>();
  private readonly instances: PixelInstance[] = [];

  preload(ids: readonly string[]): void {
    for (const id of ids) void this.load(id);
  }

  spawn(id: string, x: number, y: number, scale: number, flip = false): void {
    const sheet = this.sheets.get(id);
    if (!sheet) return;

    const interval = INTERVAL[id] ?? 0;
    if (interval > 0) {
      const last = this.lastSpawn.get(id) ?? -Infinity;
      if (performance.now() / 1000 - last < interval) return;
      this.lastSpawn.set(id, performance.now() / 1000);
    }

    const limit = LIMITS[id] ?? 8;
    let count = 0;
    for (let i = this.instances.length - 1; i >= 0; i -= 1) {
      if (this.instances[i].sheet === sheet) count += 1;
    }
    if (count >= limit) {
      for (let i = 0; i < this.instances.length; i += 1) {
        if (this.instances[i].sheet === sheet) {
          this.instances.splice(i, 1);
          break;
        }
      }
    }

    this.instances.push({ sheet, x, y, age: 0, scale, flip });
  }

  update(dt: number): void {
    for (let i = this.instances.length - 1; i >= 0; i -= 1) {
      const instance = this.instances[i];
      instance.age += dt;
      if (instance.age >= effectDuration(instance.sheet.frames, instance.sheet.fps)) {
        this.instances.splice(i, 1);
      }
    }
  }

  clear(): void {
    this.instances.length = 0;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.instances.length === 0) return;
    const smoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (const instance of this.instances) {
      const sheet = instance.sheet;
      const frame = frameIndex(instance.age, sheet.fps, sheet.frames);
      const { sx, sy } = sheetRect(frame, sheet.frameWidth, sheet.frameHeight, sheet.columns);
      ctx.save();
      ctx.translate(instance.x, instance.y);
      ctx.scale(instance.flip ? -instance.scale : instance.scale, instance.scale);
      ctx.drawImage(
        sheet.image,
        sx,
        sy,
        sheet.frameWidth,
        sheet.frameHeight,
        -sheet.pivotX,
        -sheet.pivotY,
        sheet.frameWidth,
        sheet.frameHeight,
      );
      ctx.restore();
    }
    ctx.imageSmoothingEnabled = smoothing;
  }

  private load(id: string): Promise<void> {
    const existing = this.pending.get(id);
    if (existing) return existing;

    const base = import.meta.env.BASE_URL;
    const task = fetch(`${base}fx/${id}.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`pixel fx ${id}: ${response.status}`);
        return response.json() as Promise<{
          meta?: { image?: string; pixelfx?: SheetMeta };
        }>;
      })
      .then(
        (data) =>
          new Promise<void>((resolve, reject) => {
            const file = data.meta;
            const meta = file?.pixelfx;
            if (!file?.image || !meta?.frameSize || !meta.frames) {
              reject(new Error(`pixel fx ${id}: bad meta`));
              return;
            }
            const imageName = file.image;
            const image = new Image();
            image.onload = () => {
              this.sheets.set(id, {
                image,
                frameWidth: meta.frameSize?.[0] ?? 1,
                frameHeight: meta.frameSize?.[1] ?? 1,
                columns: meta.columns ?? 1,
                frames: meta.frames ?? 1,
                fps: meta.fps ?? 30,
                pivotX: meta.pivot?.[0] ?? 0,
                pivotY: meta.pivot?.[1] ?? 0,
              });
              resolve();
            };
            image.onerror = () => reject(new Error(`pixel fx ${id}: image failed`));
            image.src = `${base}fx/${imageName}`;
          }),
      )
      .catch(() => {
        // Missing assets are not an error: the game simply runs without them.
      });

    this.pending.set(id, task);
    return task;
  }
}

/** Shared instance: Effects owns it; the renderer preloads it once. */
export const pixelFx = new PixelFx();
