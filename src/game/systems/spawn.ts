import { SPAWN } from '@/app/config';
import type { BiomeId } from '@/game/city/biomes';
import { ENEMIES, type EnemyDef } from '@/game/content/enemies';
import { Comp, type EnemyTag, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import type { Random } from '@/core/math/Random';
import { MODE_TUNING } from '@/game/mode';
import type { RunState } from '@/game/RunState';
import { isInsideWorld } from '@/game/world';

/**
 * Time-driven spawn director. Difficulty rises through three levers:
 * spawn interval, batch size and per-enemy stat scaling.
 */
export class SpawnDirector {
  private accumulator = 0;
  private readonly seen = new Set<string>();

  reset(): void {
    this.accumulator = 0;
    this.seen.clear();
  }

  update(ctx: SimContext, dt: number, spawnRadius: number): void {
    const { run, world } = ctx;
    const enemyCap = MODE_TUNING[run.mode].enemyCap;
    if (world.count(Comp.EnemyTag) >= enemyCap) {
      this.accumulator = 0;
      return;
    }

    const progress = Math.min(1, run.time / SPAWN.rampSeconds);
    const baseInterval =
      SPAWN.baseInterval + (SPAWN.minInterval - SPAWN.baseInterval) * progress;
    const interval =
      baseInterval / Math.max(0.5, run.spawnRateMul * run.stageSpawnMul);

    this.accumulator += dt;
    let guard = 0;
    while (this.accumulator >= interval && guard < 16) {
      this.accumulator -= interval;
      guard += 1;

      if (world.count(Comp.EnemyTag) >= enemyCap) {
        this.accumulator = 0;
        break;
      }

      const batch = Math.min(
        SPAWN.maxBatch,
        1 + Math.floor(run.time / SPAWN.batchEvery),
      );
      for (let i = 0; i < batch; i += 1) {
        if (world.count(Comp.EnemyTag) >= enemyCap) break;
        this.spawnOne(ctx, run, ctx.rng, spawnRadius);
      }
    }
  }

  private spawnOne(
    ctx: SimContext,
    run: RunState,
    rng: Random,
    spawnRadius: number,
  ): void {
    const playerTransform = ctx.world.get<Transform>(run.player, Comp.Transform);
    if (!playerTransform) return;

    const def = pickEnemy(run, rng, run.biome);
    const elite = def.miniBoss === true || rng.chance(0.06 + run.stageEliteChance);
    let x = 0;
    let y = 0;
    let found = false;

    // Retry a few angles so zombies never spawn inside a building footprint.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = rng.angle();
      const distance = spawnRadius + rng.range(0, 170);
      x = playerTransform.x + Math.cos(angle) * distance;
      y = playerTransform.y + Math.sin(angle) * distance;
      if (
        isInsideWorld(x, y, def.radius + 6) &&
        !ctx.city.overlaps(x, y, def.radius + 6)
      ) {
        found = true;
        break;
      }
    }
    if (!found) return;

    const tuning = MODE_TUNING[run.mode];
    const minutes = run.time / 60;
    const stageHp = 1 + (run.stage - 1) * 0.35;
    const stageDamage = 1 + (run.stage - 1) * 0.2;
    const stageSpeed = 1 + (run.stage - 1) * 0.03;
    const eliteHp = elite ? 1.8 : 1;
    const eliteDamage = elite ? 1.25 : 1;
    const eliteSpeed = elite ? 0.95 : 1;
    const hpMultiplier =
      (1 + minutes * 0.5 + Math.pow(minutes, 1.7) * 0.12) *
      stageHp *
      tuning.enemyHpMul *
      eliteHp;
    const damageMultiplier =
      (1 + minutes * 0.22) *
      stageDamage *
      tuning.enemyDamageMul *
      run.stageEnemyDamageMul *
      eliteDamage;
    const speedMultiplier =
      (1 + Math.min(0.25, minutes * 0.02)) *
      stageSpeed *
      tuning.enemySpeedMul *
      run.stageEnemySpeedMul *
      eliteSpeed;
    const miniBossLight = run.mode === 'light' && def.miniBoss === true;

    const entity = ctx.factory.createEnemy(
      def,
      x,
      y,
      miniBossLight ? hpMultiplier * 0.5 : hpMultiplier,
      miniBossLight ? damageMultiplier * 0.5 : damageMultiplier,
      speedMultiplier,
      elite,
      run.stageEnemyArmor,
    );
    if (elite) {
      const tag = ctx.world.get<EnemyTag>(entity, Comp.EnemyTag);
      if (tag) tag.xp = Math.max(1, Math.round(def.xp * 2.5));
    }

    if (def.minTime > 0 && !this.seen.has(def.id)) {
      this.seen.add(def.id);
      ctx.events.emit({
        type: 'enemyNew',
        x,
        y,
        variant: def.id,
        message: `Новый враг: ${def.name}`,
      });
    }
  }
}

function pickEnemy(
  run: RunState,
  rng: Random,
  biome: BiomeId,
): EnemyDef {
  const available = ENEMIES.filter(
    (enemy) =>
      run.time >= enemy.minTime &&
      (!enemy.biomes || enemy.biomes.includes(biome)),
  );
  let totalWeight = 0;
  for (const enemy of available) totalWeight += enemy.weight;

  let roll = rng.next() * totalWeight;
  for (const enemy of available) {
    roll -= enemy.weight;
    if (roll <= 0) return enemy;
  }
  return available[available.length - 1] ?? ENEMIES[0];
}
