import { Random } from '@/core/math/Random';
import { biomeAt } from '@/game/city/biomes';
import { Comp, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import type {
  DayPhase,
  RunState,
  WeatherKind,
} from '@/game/RunState';

/** One full day/night cycle in simulation seconds. */
const DAY_LENGTH = 240;
const PHASE_LENGTH = DAY_LENGTH / 4;
const PHASES: readonly DayPhase[] = ['day', 'dusk', 'night', 'dawn'];

const PHASE_VISIBILITY: Record<DayPhase, number> = {
  day: 1,
  dusk: 0.82,
  night: 0.5,
  dawn: 0.7,
};

const PHASE_SPEED: Record<DayPhase, number> = {
  day: 1,
  dusk: 1.05,
  night: 1.16,
  dawn: 1.04,
};

const PHASE_ATTACK_RANGE: Record<DayPhase, number> = {
  day: 1,
  dusk: 1.05,
  night: 1.15,
  dawn: 1.02,
};

const PHASE_SPAWN: Record<DayPhase, number> = {
  day: 1,
  dusk: 1.05,
  night: 1.15,
  dawn: 1.05,
};

const WEATHER_VISIBILITY: Record<WeatherKind, number> = {
  clear: 1,
  rain: 0.82,
  fog: 0.55,
  storm: 0.66,
};

const WEATHER_SPEED: Record<WeatherKind, number> = {
  clear: 1,
  rain: 0.95,
  fog: 0.9,
  storm: 1.05,
};

const WEATHER_ATTACK_RANGE: Record<WeatherKind, number> = {
  clear: 1,
  rain: 0.95,
  fog: 0.75,
  storm: 1,
};

const WEATHER_SPAWN: Record<WeatherKind, number> = {
  clear: 1,
  rain: 1.15,
  fog: 1.05,
  storm: 1.25,
};

interface WeightedWeather {
  kind: WeatherKind;
  weight: number;
}

const WEATHER_TABLE: Record<DayPhase, readonly WeightedWeather[]> = {
  day: [
    { kind: 'clear', weight: 60 },
    { kind: 'rain', weight: 22 },
    { kind: 'fog', weight: 10 },
    { kind: 'storm', weight: 8 },
  ],
  dusk: [
    { kind: 'clear', weight: 30 },
    { kind: 'rain', weight: 25 },
    { kind: 'fog', weight: 30 },
    { kind: 'storm', weight: 15 },
  ],
  night: [
    { kind: 'clear', weight: 20 },
    { kind: 'rain', weight: 25 },
    { kind: 'fog', weight: 25 },
    { kind: 'storm', weight: 30 },
  ],
  dawn: [
    { kind: 'clear', weight: 35 },
    { kind: 'rain', weight: 20 },
    { kind: 'fog', weight: 35 },
    { kind: 'storm', weight: 10 },
  ],
};

function phaseAt(time: number): DayPhase {
  const index = Math.floor((time % DAY_LENGTH) / PHASE_LENGTH);
  return PHASES[Math.max(0, Math.min(PHASES.length - 1, index))] ?? 'day';
}

/**
 * Cycles day -> dusk -> night -> dawn and rolls weather. The resulting run
 * fields are consumed by rendering (visibility) and gameplay (enemy speed,
 * attack range, spawn rate).
 */
export class WeatherDirector {
  private rng = new Random(1);
  private phase: DayPhase = 'day';
  private weather: WeatherKind = 'clear';
  private nextWeatherAt = 55;
  private biome = 'center' as RunState['biome'];

  reset(seed: number, now = 0): void {
    this.rng = new Random(seed ^ 0x5bd1e995);
    this.phase = phaseAt(now);
    this.weather = 'clear';
    this.nextWeatherAt = now + this.rng.range(45, 70);
    this.biome = 'center';
  }

  setInitialWeather(weather: WeatherKind, now = 0): void {
    this.phase = phaseAt(now);
    this.weather = weather;
    this.nextWeatherAt = now + this.rng.range(55, 95);
  }

  update(ctx: SimContext): void {
    const run = ctx.run;
    const phase = phaseAt(run.time);

    if (phase !== this.phase) {
      this.phase = phase;
      ctx.events.emit({ type: 'dayPhase', variant: phase });
    }

    if (run.time >= this.nextWeatherAt) {
      this.weather = this.rollWeather(phase);
      this.nextWeatherAt = run.time + this.rng.range(55, 95);
      ctx.events.emit({ type: 'weatherChange', variant: this.weather });
    }

    this.apply(run);

    const player = ctx.world.get<Transform>(
      run.player,
      Comp.Transform,
    );
    if (player) {
      const biome = biomeAt(player.x, player.y);
      if (biome !== this.biome) {
        this.biome = biome;
        ctx.events.emit({ type: 'biomeChange', variant: biome });
      }
      run.biome = biome;
      run.visitBiome(biome);
    }
  }

  private rollWeather(phase: DayPhase): WeatherKind {
    const table = WEATHER_TABLE[phase];
    let total = 0;
    for (const entry of table) total += entry.weight;

    let roll = this.rng.next() * total;
    for (const entry of table) {
      roll -= entry.weight;
      if (roll <= 0) return entry.kind;
    }
    return 'clear';
  }

  private apply(run: RunState): void {
    run.dayPhase = this.phase;
    run.weather = this.weather;
    run.visibility =
      PHASE_VISIBILITY[this.phase] *
      WEATHER_VISIBILITY[this.weather] *
      run.stageVisibilityMul;
    run.enemySpeedMul =
      PHASE_SPEED[this.phase] * WEATHER_SPEED[this.weather];
    run.enemyAttackRangeMul =
      PHASE_ATTACK_RANGE[this.phase] * WEATHER_ATTACK_RANGE[this.weather];
    run.spawnRateMul =
      PHASE_SPAWN[this.phase] * WEATHER_SPAWN[this.weather];
  }
}
