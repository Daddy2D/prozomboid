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
  ): boolean {
    const sheet = this.sheets.get(id);
    if (!sheet) return false;

    const durations = sheet.frames.map((frame) => frame.duration || 100);
    const index = frameAt(time, durations, sheet.frames.length);
    const frame = sheet.frames[index].frame;
    const scale = worldSize / frame.h;
    const width = frame.w * scale;
    const height = frame.h * scale;

    const smoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sheet.image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      Math.round(x - width / 2),
      Math.round(feetY - height),
      Math.round(width),
      Math.round(height),
    );
    ctx.imageSmoothingEnabled = smoothing;
    return true;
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
          meta?: { image?: string };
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
              this.sheets.set(id, { image, frames: data.frames ?? [] });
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
