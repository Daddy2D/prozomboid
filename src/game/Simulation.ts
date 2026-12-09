import { CITY } from '@/app/config';
import { createClassState } from '@/game/content/classes';
import { World, type Entity } from '@/core/ecs/World';
import { GameEvents } from '@/core/events/GameEvents';
import { Random } from '@/core/math/Random';
import type { ClassId } from '@/core/save/ClassId';
import type { CodexData } from '@/core/save/Codex';
import type { GameMode } from '@/core/save/GameMode';
import { SpatialHash } from '@/core/math/SpatialHash';
import { City } from '@/game/city/City';
import { Comp, type Health, type Transform } from '@/game/components';
import { rollEndgameOffers } from '@/game/content/endgame';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import { applyMeta } from '@/game/content/meta';
import {
  rollStageModifiers,
  STAGE_MODIFIERS,
  type StageModifierId,
} from '@/game/content/stageModifiers';
import { rollTaskRewards } from '@/game/content/taskRewards';
import {
  rollOffers,
  UPGRADES,
  type UpgradeContext,
  type UpgradeOffer,
} from '@/game/content/upgrades';
import { STARTING_WEAPONS } from '@/game/content/weapons';
import { EntityFactory } from '@/game/EntityFactory';
import { MODE_TUNING } from '@/game/mode';
import { EntityPools } from '@/game/pools';
import { RunState } from '@/game/RunState';
import type { SimContext } from '@/game/context';
import { Effects } from '@/render/Effects';
import { abilitySystem } from './systems/abilities';
import { beamSystem } from './systems/beams';
import { biomeEffectSystem } from './systems/biomes';
import { BiomeEventDirector } from './systems/biomeEvents';
import {
  classAbilityHud,
  classAbilitySystem,
  useClassAbility,
} from './systems/classAbilities';
import { BossDirector, bossSystem, type BossHudState } from './systems/bosses';
import { contactDamageSystem, projectileCollisionSystem } from './systems/combat';
import { MetroDirector, type MetroSnapshot } from './systems/metro';
import {
  RareDropDirector,
  type RareDropHudState,
} from './systems/rareDrops';
import { enemyAbilitySystem } from './systems/enemyAbilities';
import { enemyAttackSystem } from './systems/enemyAttacks';
import { lifetimeSystem } from './systems/lifetime';
import { movementSystem } from './systems/movement';
import { pickupSystem } from './systems/pickups';
import { SpawnDirector } from './systems/spawn';
import { TaskDirector, type TaskHudState } from './systems/tasks';
import { WeatherDirector } from './systems/weather';
import { worldBoundsSystem } from './systems/worldBounds';
import { weaponSystem } from './systems/weapons';
import { zoneSystem } from './systems/zones';

export type SimPhase = 'idle' | 'running' | 'levelup' | 'taskReward' | 'victory' | 'dead';

export interface StartOptions {
  stage?: number;
  mode?: GameMode;
  codex?: CodexData;
  classId?: ClassId;
  contractModifierIds?: readonly StageModifierId[];
}

const enemyScratch: Entity[] = [];

/**
 * Headless fixed-step simulation. Owns the ECS world and the run state.
 * Knows nothing about DOM, canvas or input devices, which makes it testable
 * by simply calling update() in a loop.
 */
export class Simulation {
  phase: SimPhase = 'idle';
  pendingOffers: UpgradeOffer[] = [];
  pendingTaskOffers: UpgradeOffer[] = [];

  private ctx!: SimContext;
  private readonly spawnDirector = new SpawnDirector();
  private readonly tasks = new TaskDirector();
  private readonly weather = new WeatherDirector();
  private readonly metro = new MetroDirector();
  private readonly biomeEvents = new BiomeEventDirector();
  private readonly rareDrops = new RareDropDirector();

  constructor() {
    this.reset(1);
  }

  get world(): World {
    return this.ctx.world;
  }

  get run(): RunState {
    return this.ctx.run;
  }

  get effects(): Effects {
    return this.ctx.effects;
  }

  get city(): City {
    return this.ctx.city;
  }

  get events(): GameEvents {
    return this.ctx.events;
  }

  get bossHud(): BossHudState {
    return this.ctx.bosses.hud(this.ctx.run.time);
  }

  get classHud() {
    return classAbilityHud(this.ctx.run);
  }

  useClassAbility(x: number, y: number) {
    return useClassAbility(this.ctx, x, y);
  }

  get bosses(): BossDirector {
    return this.ctx.bosses;
  }

  get taskHud(): TaskHudState {
    return this.tasks.hud(this.ctx.run);
  }

  get taskDirector(): TaskDirector {
    return this.tasks;
  }

  get weatherDirector(): WeatherDirector {
    return this.weather;
  }

  get metroSnapshot(): MetroSnapshot {
    return this.metro.snapshot;
  }

  get rareDropHud(): RareDropHudState | null {
    return this.rareDrops.hud(this.ctx);
  }

  get rareDropDirector(): RareDropDirector {
    return this.rareDrops;
  }

  /** Development-only helpers. Not exposed in the player UI. */
  devGrantLevel(): void {
    const run = this.ctx.run;
    const needed = Math.max(1, run.xpToNext - run.xp);
    run.addXp(needed);
  }

  devSetInvincible(enabled: boolean): void {
    this.ctx.run.devInvincible = enabled;
  }

  devSpawnBoss(defId: string): void {
    this.ctx.bosses.devSpawn(this.ctx, defId);
  }

  devUnlockEndgame(): void {
    if (this.ctx.run.endgameUnlocked) return;
    this.ctx.run.endgameUnlocked = true;
    this.ctx.events.emit({
      type: 'endgameUnlocked',
      message: 'Экипировка собрана! Открываются задания.',
    });
  }

  devAddMedals(amount: number): void {
    this.ctx.run.medals = Math.max(0, this.ctx.run.medals + amount);
  }

  /** Fresh run with a deterministic seed and purchased meta upgrades. */
  start(
    seed: number,
    meta: Readonly<Record<string, number>> = {},
    options: StartOptions = {},
  ): void {
    this.reset(seed);
    const run = this.ctx.run;
    run.stage = Math.max(1, Math.floor(options.stage ?? 1));
    run.mode = options.mode ?? 'normal';
    run.classId = options.classId ?? 'none';
    run.classState = createClassState(run.classId);
    if (options.codex) run.loadCodex(options.codex);
    const modifiers = rollStageModifiers(run.stage, this.ctx.rng);
    const contractModifiers = (options.contractModifierIds ?? [])
      .map((id) => STAGE_MODIFIERS[id])
      .filter(
        (modifier) =>
          Boolean(modifier) &&
          !modifiers.some((stageModifier) => stageModifier.id === modifier.id),
      );
    const allModifiers = [...modifiers, ...contractModifiers];
    run.stageModifierIds = allModifiers.map((modifier) => modifier.id);
    for (const modifier of allModifiers) {
      run.stageSpawnMul *= modifier.spawnMul;
      run.stageEnemySpeedMul *= modifier.enemySpeedMul;
      run.stageEnemyDamageMul *= modifier.enemyDamageMul;
      run.stageEliteChance += modifier.eliteChance;
      run.stageEnemyArmor += modifier.enemyArmor;
      run.stageVisibilityMul *= modifier.visibility ?? 1;
      if (modifier.weather && !run.stageWeather) {
        run.stageWeather = modifier.weather;
      }
    }
    if (run.stageWeather) this.weather.setInitialWeather(run.stageWeather, 0);
    applyMeta(
      { run, world: this.ctx.world, player: run.player },
      meta,
    );
    const tuning = MODE_TUNING[run.mode];
    run.stats.damageMul *= tuning.playerDamageMul;
    run.stats.xpMul *= tuning.playerXpMul;
    const starter = this.ctx.rng.pick(STARTING_WEAPONS);
    run.setStartingWeapon(starter);
    this.phase = 'running';

    const stageHp = 1 + (run.stage - 1) * 0.35;
    const stageDamage = 1 + (run.stage - 1) * 0.2;
    const stageSpeed = 1 + (run.stage - 1) * 0.03;
    const hpScale = stageHp * tuning.enemyHpMul;
    const damageScale = stageDamage * tuning.enemyDamageMul;
    const speedScale = stageSpeed * tuning.enemySpeedMul;

    const walker = ENEMY_BY_ID.get('walker');
    if (walker) {
      for (let i = 0; i < 8; i += 1) {
        const baseAngle = (i / 8) * Math.PI * 2;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const angle = baseAngle + this.ctx.rng.range(-0.25, 0.25);
          const distance = 330 + this.ctx.rng.range(-40, 80);
          const x = Math.cos(angle) * distance;
          const y = Math.sin(angle) * distance;
          if (this.ctx.city.overlaps(x, y, walker.radius + 4)) continue;
          this.ctx.factory.createEnemy(
            walker,
            x,
            y,
            hpScale,
            damageScale,
            speedScale,
          );
          break;
        }
      }
    }
    this.rebuildSpatial();
  }

  update(dt: number, inputX: number, inputY: number, spawnRadius: number): void {
    if (this.phase !== 'running') return;

    const ctx = this.ctx;
    const { run, world, effects, city } = ctx;
    run.time += dt;
    run.timeByBiome[run.biome] = (run.timeByBiome[run.biome] ?? 0) + dt;

    const playerTransform = world.get<Transform>(run.player, Comp.Transform);
    if (playerTransform) {
      city.ensureAround(
        playerTransform.x,
        playerTransform.y,
        Math.max(CITY.ensureRadius, spawnRadius),
      );
    }

    this.refreshEndgame();
    this.weather.update(ctx);
    this.biomeEvents.update(ctx);

    bossSystem(ctx);
    enemyAbilitySystem(ctx);
    zoneSystem(ctx, dt);
    movementSystem(ctx, inputX, inputY, dt);
    this.metro.update(ctx, dt);
    biomeEffectSystem(ctx);
    worldBoundsSystem(ctx);
    // Combat reads fresh post-movement positions. Steering above deliberately
    // uses the previous tick's snapshot: one tick of lag is invisible and
    // saves a second full hash rebuild per tick.
    this.rebuildSpatial();

    classAbilitySystem(ctx, dt);
    weaponSystem(ctx, dt);
    beamSystem(ctx, dt);
    abilitySystem(ctx, dt);
    enemyAttackSystem(ctx);
    projectileCollisionSystem(ctx);
    contactDamageSystem(ctx);
    pickupSystem(ctx);
    lifetimeSystem(ctx, dt);
    this.spawnDirector.update(ctx, dt, spawnRadius);
    ctx.bosses.update(ctx, spawnRadius);
    this.rareDrops.update(ctx);
    const completedTask = this.tasks.update(ctx);
    effects.update(dt);

    run.hitFlash = Math.max(0, run.hitFlash - dt * 2.5);
    run.shake = Math.max(0, run.shake - dt * 3);

    const health = world.get<Health>(run.player, Comp.Health);
    if (health && health.hp > 0) {
      const auraRegen = run.cemeteryAura ? 0.6 : 0;
      health.hp = Math.min(
        health.maxHp,
        health.hp + (run.stats.regen + auraRegen) * run.stats.healMul * dt,
      );
    }

    if (!health || health.hp <= 0) {
      if (health && run.abilities.has('revive') && !run.reviveUsed) {
        run.reviveUsed = true;
        health.hp = Math.max(1, health.maxHp * 0.5);
        run.playerInvulnUntil = run.time + 2;
        run.hitFlash = 0.6;
        if (playerTransform) {
          effects.text(playerTransform.x, playerTransform.y - 30, 'ВТОРОЕ ДЫХАНИЕ', '#e6ddc4', 18);
          effects.shockwave(playerTransform.x, playerTransform.y, 180, '#e6ddc4', 0.7, 6);
        }
        ctx.events.emit({
          type: 'revive',
          message: 'Второе дыхание сработало!',
        });
      } else {
        ctx.events.emit({ type: 'gameover' });
        this.phase = 'dead';
        return;
      }
    }

    if (run.victory) {
      this.phase = 'victory';
      return;
    }

    if (completedTask) {
      ctx.events.emit({
        type: 'taskCompleted',
        variant: completedTask.id,
        message: `Задание выполнено: ${completedTask.name}`,
      });
      this.pendingTaskOffers = rollTaskRewards(this.upgradeContext(), ctx.rng, 3);
      this.phase = 'taskReward';
      return;
    }

    if (run.pendingLevelUps > 0) {
      ctx.events.emit({ type: 'levelup' });
      this.phase = 'levelup';
      this.pendingOffers = this.rollLevelOffers();
    }
  }

  chooseUpgrade(id: string): void {
    if (this.phase !== 'levelup') return;

    const offer = this.pendingOffers.find((candidate) => candidate.def.id === id);
    if (!offer || offer.disabled) return;

    if (offer.def.kind === 'task') {
      if (this.tasks.activeTaskId || this.ctx.run.medals < (offer.costMedals ?? 0)) {
        return;
      }
      if (offer.taskId && this.tasks.startTask(this.ctx, offer.taskId)) {
        this.ctx.run.medals -= offer.costMedals ?? 0;
        this.ctx.events.emit({
          type: 'taskStarted',
          variant: offer.taskId,
          message: `Задание: ${offer.def.name}`,
        });
      } else {
        return;
      }
    } else {
      offer.def.apply(this.upgradeContext());
    }

    this.ctx.run.pendingLevelUps -= 1;
    this.refreshEndgame();

    if (this.ctx.run.pendingLevelUps > 0) {
      this.pendingOffers = this.rollLevelOffers();
      return;
    }

    this.pendingOffers = [];
    this.phase = 'running';
  }

  /** Rewarded revive: resumes a failed run at a share of max HP. */
  revivePlayer(ratio = 0.5): void {
    if (this.phase !== 'dead') return;
    const health = this.world.get<Health>(this.ctx.run.player, Comp.Health);
    if (!health) return;

    this.ctx.run.adReviveUsed = true;
    health.hp = Math.max(1, health.maxHp * ratio);
    this.ctx.run.playerInvulnUntil = this.ctx.run.time + 2;
    this.ctx.run.hitFlash = 0.6;
    this.phase = 'running';
    this.ctx.events.emit({ type: 'revive', message: 'Второй шанс' });
  }

  /** Rewarded reroll of the current level-up cards; once per run. */
  rerollOffers(): boolean {
    if (this.phase !== 'levelup' || this.ctx.run.rerollUsed) return false;
    this.ctx.run.rerollUsed = true;
    this.pendingOffers = this.rollLevelOffers();
    return true;
  }

  /** Applies a task-completion reward and returns to the run. */
  chooseTaskReward(id: string): void {
    if (this.phase !== 'taskReward') return;

    const offer = this.pendingTaskOffers.find(
      (candidate) => candidate.def.id === id,
    );
    if (!offer || offer.disabled) return;

    offer.def.apply(this.upgradeContext());
    this.pendingTaskOffers = [];
    this.phase = 'running';
  }

  private rollLevelOffers(): UpgradeOffer[] {
    if (this.ctx.run.endgameUnlocked) {
      return rollEndgameOffers(
        this.upgradeContext(),
        this.ctx.rng,
        this.tasks.activeTaskId,
        this.tasks.completedTaskIds,
      );
    }
    return rollOffers(this.upgradeContext(), this.ctx.rng, 3);
  }

  private refreshEndgame(): void {
    const run = this.ctx.run;
    if (run.endgameUnlocked) return;

    const ctx = this.upgradeContext();
    const hasBuildUpgrade = UPGRADES.some(
      (upgrade) =>
        (upgrade.kind === 'weapon' || upgrade.kind === 'passive') &&
        upgrade.available(ctx),
    );

    if (hasBuildUpgrade) return;

    run.endgameUnlocked = true;
    this.ctx.events.emit({
      type: 'endgameUnlocked',
      message: 'Экипировка собрана! Открываются задания.',
    });
  }

  private reset(seed: number): void {
    const world = new World();
    const run = new RunState();
    const effects = new Effects();
    const pools = new EntityPools(world);
    const factory = new EntityFactory(world, pools);
    const city = new City(seed);
    const bosses = new BossDirector();

    this.ctx = {
      world,
      run,
      factory,
      effects,
      rng: new Random(seed),
      spatial: new SpatialHash(96),
      city,
      pools,
      events: new GameEvents(),
      bosses,
      metro: this.metro,
      rareDrops: this.rareDrops,
    };

    city.ensureAround(0, 0, CITY.ensureRadius);
    run.player = factory.createPlayer(0, 0);
    this.phase = 'idle';
    this.pendingOffers = [];
    this.pendingTaskOffers = [];
    this.spawnDirector.reset();
    bosses.reset();
    this.tasks.reset();
    this.weather.reset(seed);
    this.metro.reset(seed);
    this.biomeEvents.reset(seed);
    this.rareDrops.reset(seed);
  }

  private rebuildSpatial(): void {
    const { world, spatial } = this.ctx;
    spatial.clear();
    for (const entity of world.queryInto(Comp.EnemyTag | Comp.Transform, enemyScratch)) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      if (transform) spatial.insert(entity, transform.x, transform.y);
    }
  }

  private upgradeContext(): UpgradeContext {
    return {
      run: this.ctx.run,
      world: this.ctx.world,
      player: this.ctx.run.player,
    };
  }
}
