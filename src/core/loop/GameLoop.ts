import { FIXED_DT, MAX_FRAME_DT } from '@/app/config';

/**
 * Fixed-timestep accumulator loop.
 * Simulation always advances in FIXED_DT chunks; rendering receives the
 * interpolation alpha between the last two simulation states.
 */
export class GameLoop {
  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;

  constructor(
    private readonly onUpdate: (dt: number) => void,
    private readonly onRender: (alpha: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;

    const frameTime = Math.min((now - this.lastTime) / 1000, MAX_FRAME_DT);
    this.lastTime = now;
    this.accumulator += frameTime;

    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 8) {
      this.onUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps += 1;
    }

    // If the tab was suspended for a long time, drop the backlog instead of
    // running a "spiral of death".
    if (steps === 8) this.accumulator = 0;

    this.onRender(this.accumulator / FIXED_DT);
    this.rafId = requestAnimationFrame(this.frame);
  };
}
