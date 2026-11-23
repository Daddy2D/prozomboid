import type { Entity } from '@/core/ecs/World';
import {
  Comp,
  type BossTag,
  type Health,
  type Transform,
  type Velocity,
} from '@/game/components';
import { BIOMES, type BiomeId } from '@/game/city/biomes';
import {
  BOSSES,
  BOSS_BY_ID,
  BOSS_INTERVAL,
  CHAMPION,
  type BossDef,
} from '@/game/content/bosses';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import type { SimContext } from '@/game/context';
import { MODE_TUNING } from '@/game/mode';
import { edgeSlowAt, isInsideWorld } from '@/game/world';
import { damagePlayerArea } from './combat';

interface ActiveBoss {
  entity: Entity;
  def: BossDef;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  noticed: boolean;
  enraged: boolean;
  phase: 1 | 2 | 3;
}

/** Boss phases are driven by health, not wall-clock time. */
export function bossStage(
  def: BossDef,
  hp: number,
  maxHp: number,
): 1 | 2 | 3 {
  if (maxHp <= 0) return 1;
  const ratio = hp / maxHp;
  if (def.mechanic === 'champion' && ratio <= 0.25) return 3;
  if (ratio <= def.enrageAt) return 2;
  return 1;
}

export function bossPhasePulseInterval(stage: 1 | 2 | 3): number {
  if (stage >= 3) return 3.2;
  if (stage === 2) return 6.2;
  return Number.POSITIVE_INFINITY;
}

export const BOSS_ARENA_RADIUS = 520;

function spawnPhaseAdds(
  ctx: SimContext,
  x: number,
  y: number,
  enemyId: string,
  count: number,
): void {
  const def = ENEMY_BY_ID.get(enemyId);
  if (!def) return;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + x * 0.01;
    ctx.factory.createEnemy(
      def,
      x + Math.cos(angle) * 120,
      y + Math.sin(angle) * 120,
      1.1,
      1.05,
      1,
      false,
    );
  }
}

export interface BossSnapshot {
  defId: string;
  name: string;
  title: string;
  biomeId: BiomeId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  noticed: boolean;
  enraged: boolean;
  phase: 1 | 2 | 3;
}

export interface BossHudState {
  active: BossSnapshot | null;
  nextBossIn: number;
  defeated: number;
  nextIsFinal: boolean;
  nextBiomeId: BiomeId;
  nextBossId: string;
  finished: boolean;
}

const bossScratch: Entity[] = [];

/**
 * Owns the 5-minute boss cadence, spawn marker and the active boss snapshot.
 * AI itself lives in bossSystem so all ECS state stays inside the simulation.
 */
export class BossDirector {
  private nextBossAt = BOSS_INTERVAL;
  private active: ActiveBoss | null = null;
  private defeatedCount = 0;
  private finished = false;

  get defeated(): number {
    return this.defeatedCount;
  }

  reset(): void {
    this.nextBossAt = BOSS_INTERVAL;
    this.active = null;
    this.defeatedCount = 0;
    this.finished = false;
  }

  hud(now: number): BossHudState {
    const active = this.active;
    return {
      active: active
        ? {
            defId: active.def.id,
            name: active.def.name,
            title: active.def.title,
            biomeId: active.def.biome,
            x: active.x,
            y: active.y,
            hp: active.hp,
            maxHp: active.maxHp,
            noticed: active.noticed,
            enraged: active.enraged,
            phase: active.phase,
          }
        : null,
      nextBossIn: active || this.finished ? 0 : Math.max(0, this.nextBossAt - now),
      defeated: this.defeatedCount,
      nextIsFinal:
        !this.finished && this.defeatedCount >= BOSSES.length,
      nextBiomeId:
        this.defeatedCount >= BOSSES.length
          ? CHAMPION.biome
          : (BOSSES[this.defeatedCount % BOSSES.length]?.biome ?? 'center'),
      nextBossId:
        this.defeatedCount >= BOSSES.length
          ? CHAMPION.id
          : (BOSSES[this.defeatedCount % BOSSES.length]?.id ?? ''),
      finished: this.finished,
    };
  }

  update(ctx: SimContext, spawnRadius: number): void {
    const { world, run } = ctx;

    if (this.finished) return;

    if (this.active) {
      const entity = this.active.entity;
      const transform = world.get<Transform>(entity, Comp.Transform);
      const health = world.get<Health>(entity, Comp.Health);
      const tag = world.get<BossTag>(entity, Comp.BossTag);

      if (!world.isActive(entity) || !transform || !health || !tag) {
        this.active = null;
        this.nextBossAt = run.time + BOSS_INTERVAL;
        return;
      }

      this.active.x = transform.x;
      this.active.y = transform.y;
      this.active.hp = health.hp;
      this.active.maxHp = health.maxHp;
      this.active.noticed = tag.noticed;
      this.active.enraged = tag.enraged;
      this.active.phase = tag.phase3 ? 3 : tag.phase2 ? 2 : 1;
      return;
    }

    if (run.time < this.nextBossAt) return;
    this.spawn(ctx, spawnRadius);
  }

  /** Developer-only: replace the active boss with a chosen one near the player. */
  devSpawn(ctx: SimContext, defId: string): void {
    if (this.active) {
      ctx.world.destroy(this.active.entity);
      this.active = null;
    }

    const def = BOSS_BY_ID.get(defId);
    const playerTransform = ctx.world.get<Transform>(
      ctx.run.player,
      Comp.Transform,
    );
    if (!def || !playerTransform) return;
    ctx.run.encounterBoss(def.id);

    ctx.city.ensureAround(playerTransform.x, playerTransform.y, 900);
    let x = playerTransform.x + 520;
    let y = playerTransform.y;

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const angle = ctx.rng.angle();
      const distance = ctx.rng.range(430, 650);
      const candidateX = playerTransform.x + Math.cos(angle) * distance;
      const candidateY = playerTransform.y + Math.sin(angle) * distance;
      if (!ctx.city.overlaps(candidateX, candidateY, def.radius + 10)) {
        x = candidateX;
        y = candidateY;
        break;
      }
    }

    const hpMultiplier = 1 + ctx.run.level * 0.28 + this.defeatedCount * 0.55;
    const damageMultiplier = 1 + ctx.run.level * 0.045 + this.defeatedCount * 0.12;
    const entity = ctx.factory.createBoss(def, x, y, hpMultiplier, damageMultiplier);

    this.active = {
      entity,
      def,
      x,
      y,
      hp: def.hp * hpMultiplier,
      maxHp: def.hp * hpMultiplier,
      noticed: false,
      enraged: false,
      phase: 1,
    };
    ctx.events.emit({
      type: 'bossSpawn',
      x,
      y,
      variant: def.id,
      message: `${def.name} появился на карте! Дойди до метки.`,
    });
  }

  onBossKilled(ctx: SimContext, entity: Entity, tag: BossTag): void {
    if (!this.active || this.active.entity !== entity) return;
    const def = BOSS_BY_ID.get(tag.defId);
    if (!def) return;
    ctx.run.defeatBoss(def.id);
    const transform = ctx.world.get<Transform>(entity, Comp.Transform);
    const x = transform?.x ?? this.active.x;
    const y = transform?.y ?? this.active.y;

    def.reward.apply({
      run: ctx.run,
      world: ctx.world,
      player: ctx.run.player,
    });
    const noGold = ctx.run.mode === 'light';
    if (!noGold) {
      ctx.run.bonusGold += def.reward.gold;
      ctx.effects.text(x, y - 54, `+${def.reward.gold} золота`, '#d8a544', 18);
    }
    ctx.run.bossesDefeated += 1;
    ctx.effects.death(x, y, def.accent, 46);
    ctx.effects.shockwave(x, y, 260, def.accent, 0.8, 8);
    ctx.run.shake = Math.max(ctx.run.shake, 1);
    ctx.events.emit({
      type: 'bossReward',
      x,
      y,
      variant: def.id,
      message: noGold
        ? `${def.name} повержен! ${def.reward.text}`
        : `${def.name} повержен! ${def.reward.text} +${def.reward.gold} золота.`,
    });

    this.defeatedCount += 1;
    this.active = null;

    if (def.id === CHAMPION.id) {
      this.finished = true;
      ctx.run.victory = true;
      ctx.events.emit({
        type: 'victory',
        message: 'Уровень пройден! Чемпион повержен.',
      });
      return;
    }

    this.nextBossAt = ctx.run.time + BOSS_INTERVAL;
  }

  private spawn(ctx: SimContext, spawnRadius: number): void {
    const playerTransform = ctx.world.get<Transform>(
      ctx.run.player,
      Comp.Transform,
    );
    if (!playerTransform) return;

    const isFinal = this.defeatedCount >= BOSSES.length;
    const def = isFinal
      ? CHAMPION
      : BOSSES[this.defeatedCount % BOSSES.length];
    const biome = BIOMES[def.biome];

    // Each boss belongs to a district. Generate that district and search for
    // a free spot close to its centre, spiralling outward when buildings block
    // the exact centre.
    const searchRadius = Math.max(1800, spawnRadius + 700);
    ctx.city.ensureAround(biome.centerX, biome.centerY, searchRadius);

    let x = biome.centerX;
    let y = biome.centerY;
    let found = !ctx.city.overlaps(x, y, def.radius + 12);

    for (let ring = 1; ring <= 10 && !found; ring += 1) {
      const distance = ring * 90;
      const steps = 8 + ring * 4;
      for (let index = 0; index < steps; index += 1) {
        const angle = (index / steps) * Math.PI * 2 + ring * 0.31;
        const candidateX = biome.centerX + Math.cos(angle) * distance;
        const candidateY = biome.centerY + Math.sin(angle) * distance;
        if (!ctx.city.overlaps(candidateX, candidateY, def.radius + 12)) {
          x = candidateX;
          y = candidateY;
          found = true;
          break;
        }
      }
    }

    // Safety net: if the biome centre is completely built over, fall back to
    // the old player-relative ring so the boss never silently fails to spawn.
    if (!found) {
      const minDistance = Math.max(760, spawnRadius + 80);
      const maxDistance = Math.max(minDistance + 220, spawnRadius + 420);
      ctx.city.ensureAround(
        playerTransform.x,
        playerTransform.y,
        maxDistance + def.radius + 200,
      );

      for (let attempt = 0; attempt < 48; attempt += 1) {
        const angle = ctx.rng.angle();
        const distance = ctx.rng.range(minDistance, maxDistance);
        x = playerTransform.x + Math.cos(angle) * distance;
        y = playerTransform.y + Math.sin(angle) * distance;
        if (
          isInsideWorld(x, y, def.radius + 12) &&
          !ctx.city.overlaps(x, y, def.radius + 12)
        ) {
          found = true;
          break;
        }
      }
    }

    if (!found) return;
    ctx.run.encounterBoss(def.id);

    const tuning = MODE_TUNING[ctx.run.mode];
    const finalMultiplier = isFinal ? 1.35 : 1;
    const stageHp = 1 + (ctx.run.stage - 1) * 0.4;
    const stageDamage = 1 + (ctx.run.stage - 1) * 0.22;
    const hpMultiplier =
      (1 + ctx.run.level * 0.28 + this.defeatedCount * 0.55) *
      finalMultiplier *
      stageHp *
      tuning.bossHpMul;
    const damageMultiplier =
      (1 + ctx.run.level * 0.045 + this.defeatedCount * 0.12) *
      finalMultiplier *
      stageDamage *
      tuning.bossDamageMul;
    const entity = ctx.factory.createBoss(
      def,
      x,
      y,
      hpMultiplier,
      damageMultiplier,
    );

    this.active = {
      entity,
      def,
      x,
      y,
      hp: def.hp * hpMultiplier,
      maxHp: def.hp * hpMultiplier,
      noticed: false,
      enraged: false,
      phase: 1,
    };

    ctx.events.emit({
      type: 'bossSpawn',
      x,
      y,
      variant: def.id,
      message: isFinal
        ? 'Чемпион появился в центре города! Это последний бой.'
        : `${def.name} появился в биоме «${biome.name}»! Дойди до метки.`,
    });
  }
}

/**
 * Per-boss AI. Runs before movement so the charge/blink state machine can set
 * velocities that the shared integrator applies in the same tick.
 */
export function bossSystem(ctx: SimContext): void {
  const { world, run } = ctx;
  const bosses = world.queryInto(
    Comp.BossTag | Comp.Transform | Comp.Velocity | Comp.EnemyTag | Comp.Health,
    bossScratch,
  );
  if (bosses.length === 0) return;

  const playerTransform = world.get<Transform>(run.player, Comp.Transform);
  if (!playerTransform) return;

  const now = run.time;

  for (const entity of bosses) {
    const tag = world.get<BossTag>(entity, Comp.BossTag);
    const transform = world.get<Transform>(entity, Comp.Transform);
    const velocity = world.get<Velocity>(entity, Comp.Velocity);
    const health = world.get<Health>(entity, Comp.Health);
    if (!tag || !transform || !velocity || !health) continue;

    const def = BOSS_BY_ID.get(tag.defId);
    if (!def) continue;

    ctx.city.ensureAround(transform.x, transform.y, 640);

    const dx = playerTransform.x - transform.x;
    const dy = playerTransform.y - transform.y;
    const distance = Math.hypot(dx, dy) || 1;

    if (!tag.noticed) {
      if (distance <= def.detectRadius) {
        tag.noticed = true;
        tag.phase = 'chase';
        tag.arenaX = transform.x;
        tag.arenaY = transform.y;
        const firstDelay = def.mechanic === 'druid' ? 1.2 : 1.1;
        tag.nextAbilityAt = now + firstDelay;
        tag.nextSecondaryAt = now + (def.blinkCooldown ?? 8);
        ctx.events.emit({
          type: 'bossAggro',
          variant: def.id,
          message: `${def.name} заметил тебя!`,
          x: transform.x,
          y: transform.y,
        });
      } else {
        velocity.x = 0;
        velocity.y = 0;
        continue;
      }
    }

    const stage = bossStage(def, health.hp, health.maxHp);
    if (stage >= 2 && !tag.phase2) {
      tag.phase2 = true;
      tag.enraged = true;
      tag.nextAbilityAt = Math.min(tag.nextAbilityAt, now + 0.4);
      tag.nextPhasePulseAt = now + 1.2;
      ctx.effects.shockwave(
        transform.x,
        transform.y,
        BOSS_ARENA_RADIUS * 0.55,
        def.accent,
        0.7,
        5,
      );
      ctx.effects.text(transform.x, transform.y - 54, 'ФАЗА 2', def.accent, 18);
      ctx.run.shake = Math.max(ctx.run.shake, 0.7);
      spawnPhaseAdds(ctx, transform.x, transform.y, 'runner', 2);
      ctx.events.emit({
        type: 'bossPhase2',
        variant: def.id,
        message: `${def.name}: вторая фаза!`,
        x: transform.x,
        y: transform.y,
      });
    }

    if (stage >= 3 && !tag.phase3) {
      tag.phase3 = true;
      tag.nextPhasePulseAt = now + 0.8;
      ctx.effects.shockwave(
        transform.x,
        transform.y,
        BOSS_ARENA_RADIUS * 0.7,
        def.accent,
        0.8,
        7,
      );
      ctx.effects.text(transform.x, transform.y - 70, 'ФАЗА 3', def.accent, 20);
      ctx.run.shake = Math.max(ctx.run.shake, 1);
      spawnPhaseAdds(ctx, transform.x, transform.y, 'brute', 2);
      ctx.events.emit({
        type: 'bossPhase3',
        variant: def.id,
        message: `${def.name}: последняя фаза!`,
        x: transform.x,
        y: transform.y,
      });
    }

    if (tag.phase === 'windup') {
      velocity.x = 0;
      velocity.y = 0;
      if (now >= tag.phaseUntil) resolveWindup(ctx, def, tag, transform, now);
      continue;
    }

    if (tag.phase === 'recover') {
      velocity.x = 0;
      velocity.y = 0;
      if (now >= tag.phaseUntil) tag.phase = 'chase';
      continue;
    }

    if (tag.phase === 'charge') {
      updateCharge(ctx, def, tag, transform, velocity, now);
      continue;
    }

    if (tag.phase === 'chase' && tag.phase2 && now >= tag.nextPhasePulseAt) {
      const pulseStage = tag.phase3 ? 3 : 2;
      const pulseCount = pulseStage === 3 ? 16 : 10;
      const pulseSpeed = pulseStage === 3 ? 300 : 240;
      const pulseDamage = def.damage * (pulseStage === 3 ? 0.55 : 0.4);
      const baseAngle = now * 0.4;
      for (let index = 0; index < pulseCount; index += 1) {
        const angle = baseAngle + (index / pulseCount) * Math.PI * 2;
        ctx.factory.createProjectile(
          transform.x + Math.cos(angle) * (def.radius + 8),
          transform.y + Math.sin(angle) * (def.radius + 8),
          Math.cos(angle) * pulseSpeed,
          Math.sin(angle) * pulseSpeed,
          pulseDamage,
          0,
          2.4,
          def.accent,
          6,
          0,
          0,
          true,
        );
      }
      ctx.effects.shockwave(
        transform.x,
        transform.y,
        def.radius + 90,
        def.accent,
        0.45,
        4,
      );
      ctx.events.emit({
        type: 'bossPhasePulse',
        variant: def.id,
        x: transform.x,
        y: transform.y,
      });
      tag.nextPhasePulseAt = now + bossPhasePulseInterval(pulseStage);
    }

    switch (def.mechanic) {
      case 'charger':
        updateCharger(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'pyromancer':
        updatePyromancer(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'druid':
        updateDruid(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'colossus':
        updateColossus(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'reaper':
        updateReaper(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'champion':
        updateChampion(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
      case 'admiral':
        updateAdmiral(ctx, def, tag, transform, velocity, now, distance, dx, dy);
        break;
    }

    if (tag.phase === 'chase') {
      const water = ctx.city.isWater(transform.x, transform.y) ? 0.5 : 1;
      const edge = edgeSlowAt(transform.x, transform.y);
      velocity.x *= water * edge;
      velocity.y *= water * edge;
    }
  }
}

function updateCharger(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  const speed = def.speed * (tag.enraged ? 1.3 : 1);
  velocity.x = (dx / distance) * speed;
  velocity.y = (dy / distance) * speed;

  if (now < tag.nextAbilityAt || distance > 760) return;

  tag.phase = 'windup';
  tag.phaseUntil = now + (def.chargeWindup ?? 1);
  tag.pendingAbility = 'charge';
  const direction = chooseChargeDirection(ctx, transform, dx, dy, def);
  tag.dirX = direction.x;
  tag.dirY = direction.y;
  tag.telegraph = 'line';
  tag.telegraphX = transform.x;
  tag.telegraphY = transform.y;
  tag.telegraphLength =
    (def.chargeSpeed ?? 620) * (def.chargeDuration ?? 0.55) + 140;
  tag.telegraphWidth = def.radius * 1.9;
  velocity.x = 0;
  velocity.y = 0;
  ctx.events.emit({
    type: 'bossTelegraph',
    x: transform.x,
    y: transform.y,
    message: `${def.name} готовит рывок!`,
  });
}

function updateCharge(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
): void {
  const speed = (def.chargeSpeed ?? 620) * (tag.enraged ? 1.12 : 1);
  velocity.x = tag.dirX * speed;
  velocity.y = tag.dirY * speed;

  const lookAhead = def.radius + speed * 0.07;
  const blocked = ctx.city.overlaps(
    transform.x + tag.dirX * lookAhead,
    transform.y + tag.dirY * lookAhead,
    def.radius * 0.8,
  );

  if (now >= tag.phaseUntil || blocked) {
    finishCharge(ctx, def, tag, transform, now, velocity);
  }
}

function finishCharge(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  now: number,
  velocity: Velocity,
): void {
  tag.phase = 'recover';
  tag.phaseUntil = now + 0.65;
  tag.nextAbilityAt =
    now + (def.chargeCooldown ?? 7) * (tag.enraged ? 0.65 : 1);
  tag.telegraph = 'none';
  velocity.x = 0;
  velocity.y = 0;

  damagePlayerArea(
    ctx,
    transform.x,
    transform.y,
    def.shockwaveRadius ?? 140,
    def.shockwaveDamage ?? 24,
  );
  ctx.effects.death(transform.x, transform.y, def.accent, 28);
  ctx.effects.shockwave(
    transform.x,
    transform.y,
    def.shockwaveRadius ?? 140,
    def.accent,
    0.6,
    6,
  );
  ctx.run.shake = Math.max(ctx.run.shake, 0.7);
  ctx.events.emit({ type: 'bossSlam', x: transform.x, y: transform.y });
}

/**
 * Picks a charge lane that is not immediately blocked by a building. The
 * telegraph reflects the chosen direction, so the player can actually dodge.
 */
function chooseChargeDirection(
  ctx: SimContext,
  transform: Transform,
  dx: number,
  dy: number,
  def: BossDef,
): { x: number; y: number } {
  const base = Math.atan2(dy, dx);
  const offsets = [0, 0.22, -0.22, 0.45, -0.45, 0.7, -0.7, 1.0, -1.0];

  for (const offset of offsets) {
    const angle = base + offset;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    let clear = true;
    for (const look of [110, 220, 340]) {
      if (
        ctx.city.overlaps(
          transform.x + x * look,
          transform.y + y * look,
          def.radius * 0.8,
        )
      ) {
        clear = false;
        break;
      }
    }
    if (clear) return { x, y };
  }

  return { x: Math.cos(base), y: Math.sin(base) };
}

function updatePyromancer(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  if (
    now >= tag.nextSecondaryAt ||
    (distance < 230 && now >= tag.nextSecondaryAt - 3)
  ) {
    if (tryBlink(ctx, def, transform, velocity, dx, dy)) {
      tag.nextSecondaryAt =
        now + (def.blinkCooldown ?? 8) * (tag.enraged ? 0.7 : 1);
      return;
    }
  }

  keepDistance(velocity, def.speed, distance, dx, dy, 250, 420);

  if (now < tag.nextAbilityAt) return;

  const baseAngle = Math.atan2(dy, dx);
  const count = def.volleyCount ?? 5;
  const spread = def.volleySpread ?? 0.9;
  const projectileSpeed = def.projectileSpeed ?? 260;
  const damage =
    (def.projectileDamage ?? 10) * (tag.enraged ? 1.25 : 1);

  for (let i = 0; i < count; i += 1) {
    const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
    const angle = baseAngle + offset;
    ctx.factory.createProjectile(
      transform.x + Math.cos(angle) * (def.radius + 6),
      transform.y + Math.sin(angle) * (def.radius + 6),
      Math.cos(angle) * projectileSpeed,
      Math.sin(angle) * projectileSpeed,
      damage,
      0,
      2.8,
      def.accent,
      6,
      0,
      0,
      true,
    );
  }

  tag.nextAbilityAt =
    now + (def.volleyCooldown ?? 3.2) * (tag.enraged ? 0.7 : 1);
  ctx.effects.hit(transform.x, transform.y, def.accent, 8);
  ctx.events.emit({ type: 'bossVolley', x: transform.x, y: transform.y });
}

function updateDruid(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  const retreatRange = def.retreatRange ?? 430;
  const retreatSpeed = (def.retreatSpeed ?? 185) * (tag.enraged ? 1.2 : 1);

  if (distance < retreatRange) {
    velocity.x = (-dx / distance) * retreatSpeed;
    velocity.y = (-dy / distance) * retreatSpeed;
  } else if (distance > retreatRange + 150) {
    velocity.x = (dx / distance) * def.speed;
    velocity.y = (dy / distance) * def.speed;
  } else {
    velocity.x = (-dy / distance) * def.speed * 0.45;
    velocity.y = (dx / distance) * def.speed * 0.45;
  }

  if (now < tag.nextAbilityAt) return;

  const count = (def.zoneCount ?? 3) + (tag.enraged ? 1 : 0);
  const radius = def.zoneRadius ?? 150;
  const ttl = def.zoneTtl ?? 6;
  const slow = def.zoneSlow ?? 0.35;
  const playerX = transform.x + dx;
  const playerY = transform.y + dy;

  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + ctx.rng.range(-0.35, 0.35);
    const spread = i === 0 ? 0 : radius * 0.62;
    const x = playerX + Math.cos(angle) * spread;
    const y = playerY + Math.sin(angle) * spread;

    if (ctx.city.overlaps(x, y, radius * 0.35)) continue;
    ctx.factory.createZone(x, y, radius, ttl, slow, def.accent);
  }

  tag.nextAbilityAt =
    now + (def.zoneCooldown ?? 7.5) * (tag.enraged ? 0.7 : 1);
  ctx.effects.shockwave(playerX, playerY, radius, def.accent, 0.5, 4);
  ctx.events.emit({ type: 'bossZones', x: playerX, y: playerY });
}

function updateColossus(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  const speed = def.speed * (tag.enraged ? 1.5 : 1);
  velocity.x = (dx / distance) * speed;
  velocity.y = (dy / distance) * speed;

  const stompRadius = def.stompRadius ?? 200;
  if (now < tag.nextAbilityAt || distance > stompRadius * 0.85) return;

  tag.phase = 'windup';
  tag.phaseUntil = now + (def.stompWindup ?? 0.9);
  tag.pendingAbility = 'stomp';
  tag.telegraph = 'circle';
  tag.telegraphX = transform.x;
  tag.telegraphY = transform.y;
  tag.telegraphRadius = stompRadius;
  velocity.x = 0;
  velocity.y = 0;
  ctx.events.emit({
    type: 'bossTelegraph',
    x: transform.x,
    y: transform.y,
    message: `${def.name} готовит удар по земле!`,
  });
}

function updateReaper(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  if (
    now >= tag.nextSecondaryAt ||
    (distance < 190 && now >= tag.nextSecondaryAt - 3)
  ) {
    if (tryBlink(ctx, def, transform, velocity, dx, dy)) {
      tag.nextSecondaryAt =
        now + (def.blinkCooldown ?? 9) * (tag.enraged ? 0.7 : 1);
      return;
    }
  }

  const speed = def.speed * (tag.enraged ? 1.2 : 1);
  velocity.x = (dx / distance) * speed;
  velocity.y = (dy / distance) * speed;

  if (now < tag.nextAbilityAt || distance > 820) return;

  tag.phase = 'windup';
  tag.phaseUntil = now + (def.markWindup ?? 1.1);
  tag.pendingAbility = 'mark';
  tag.telegraph = 'circle';
  tag.telegraphX = transform.x + dx;
  tag.telegraphY = transform.y + dy;
  tag.telegraphRadius = def.markRadius ?? 120;
  velocity.x = 0;
  velocity.y = 0;
  ctx.events.emit({
    type: 'bossTelegraph',
    x: tag.telegraphX,
    y: tag.telegraphY,
    message: `${def.name} метит твою позицию!`,
  });
}

function updateAdmiral(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  const speed = def.speed * (tag.enraged ? 1.15 : 1);
  velocity.x = (dx / distance) * speed;
  velocity.y = (dy / distance) * speed;

  if (now < tag.nextAbilityAt) return;

  const waveRadius = def.waveRadius ?? 430;
  const useWave =
    tag.abilityStep % 2 === 0 && distance <= waveRadius * 1.1;

  if (useWave) {
    tag.phase = 'windup';
    tag.phaseUntil = now + (def.waveWindup ?? 1.1);
    tag.pendingAbility = 'admiralWave';
    tag.telegraph = 'circle';
    tag.telegraphX = transform.x;
    tag.telegraphY = transform.y;
    tag.telegraphRadius = waveRadius;
    velocity.x = 0;
    velocity.y = 0;
    ctx.events.emit({
      type: 'bossTelegraph',
      x: transform.x,
      y: transform.y,
      message: `${def.name} поднимает волну!`,
    });
  } else {
    const targetX = transform.x + dx;
    const targetY = transform.y + dy;
    tag.phase = 'windup';
    tag.phaseUntil = now + (def.mortarWindup ?? 0.9);
    tag.pendingAbility = 'admiralMortar';
    tag.telegraph = 'circle';
    tag.telegraphX = targetX;
    tag.telegraphY = targetY;
    tag.telegraphRadius = def.mortarRadius ?? 135;
    tag.targetX = targetX;
    tag.targetY = targetY;
    velocity.x = 0;
    velocity.y = 0;
    ctx.events.emit({
      type: 'bossTelegraph',
      x: targetX,
      y: targetY,
      message: `${def.name} наводит миномёт!`,
    });
  }

  tag.abilityStep += 1;
}

function updateChampion(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  velocity: Velocity,
  now: number,
  distance: number,
  dx: number,
  dy: number,
): void {
  const speed = def.speed * (tag.enraged ? 1.2 : 1);
  velocity.x = (dx / distance) * speed;
  velocity.y = (dy / distance) * speed;

  if (now < tag.nextAbilityAt) return;

  const step = tag.abilityStep % 6;
  tag.abilityStep += 1;
  const cooldown = (def.chargeCooldown ?? 2.8) * (tag.enraged ? 0.65 : 1);
  const playerX = transform.x + dx;
  const playerY = transform.y + dy;

  switch (step) {
    case 0: {
      tag.phase = 'windup';
      tag.phaseUntil = now + (def.chargeWindup ?? 0.9);
      tag.pendingAbility = 'charge';
      const direction = chooseChargeDirection(ctx, transform, dx, dy, def);
      tag.dirX = direction.x;
      tag.dirY = direction.y;
      tag.telegraph = 'line';
      tag.telegraphX = transform.x;
      tag.telegraphY = transform.y;
      tag.telegraphLength =
        (def.chargeSpeed ?? 680) * (def.chargeDuration ?? 0.5) + 160;
      tag.telegraphWidth = def.radius * 1.8;
      velocity.x = 0;
      velocity.y = 0;
      ctx.events.emit({
        type: 'bossTelegraph',
        x: transform.x,
        y: transform.y,
        message: 'Чемпион готовит рывок!',
      });
      break;
    }
    case 1: {
      const count = def.volleyCount ?? 7;
      const spread = def.volleySpread ?? 1.2;
      const baseAngle = Math.atan2(dy, dx);
      const damage =
        (def.projectileDamage ?? 18) * (tag.enraged ? 1.25 : 1);
      for (let i = 0; i < count; i += 1) {
        const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
        const angle = baseAngle + offset;
        ctx.factory.createProjectile(
          transform.x + Math.cos(angle) * (def.radius + 6),
          transform.y + Math.sin(angle) * (def.radius + 6),
          Math.cos(angle) * (def.projectileSpeed ?? 300),
          Math.sin(angle) * (def.projectileSpeed ?? 300),
          damage,
          0,
          2.8,
          def.accent,
          6,
          0,
          0,
          true,
        );
      }
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.35;
      tag.nextAbilityAt = now + cooldown;
      ctx.effects.hit(transform.x, transform.y, def.accent, 10);
      ctx.events.emit({ type: 'bossVolley', x: transform.x, y: transform.y });
      break;
    }
    case 2: {
      const count = def.zoneCount ?? 4;
      const radius = def.zoneRadius ?? 170;
      for (let i = 0; i < count; i += 1) {
        const angle =
          (i / count) * Math.PI * 2 + ctx.rng.range(-0.35, 0.35);
        const spread = i === 0 ? 0 : radius * 0.62;
        const x = playerX + Math.cos(angle) * spread;
        const y = playerY + Math.sin(angle) * spread;
        if (ctx.city.overlaps(x, y, radius * 0.35)) continue;
        ctx.factory.createZone(
          x,
          y,
          radius,
          def.zoneTtl ?? 6,
          def.zoneSlow ?? 0.3,
          def.accent,
        );
      }
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.35;
      tag.nextAbilityAt = now + cooldown;
      ctx.effects.shockwave(playerX, playerY, radius, def.accent, 0.5, 4);
      ctx.events.emit({ type: 'bossZones', x: playerX, y: playerY });
      break;
    }
    case 3: {
      tag.phase = 'windup';
      tag.phaseUntil = now + (def.stompWindup ?? 0.8);
      tag.pendingAbility = 'stomp';
      tag.telegraph = 'circle';
      tag.telegraphX = transform.x;
      tag.telegraphY = transform.y;
      tag.telegraphRadius = def.stompRadius ?? 320;
      velocity.x = 0;
      velocity.y = 0;
      ctx.events.emit({
        type: 'bossTelegraph',
        x: transform.x,
        y: transform.y,
        message: 'Чемпион готовит удар по земле!',
      });
      break;
    }
    case 4: {
      tag.phase = 'windup';
      tag.phaseUntil = now + (def.markWindup ?? 1);
      tag.pendingAbility = 'mark';
      tag.telegraph = 'circle';
      tag.telegraphX = playerX;
      tag.telegraphY = playerY;
      tag.telegraphRadius = def.markRadius ?? 150;
      velocity.x = 0;
      velocity.y = 0;
      ctx.events.emit({
        type: 'bossTelegraph',
        x: playerX,
        y: playerY,
        message: 'Чемпион метит твою позицию!',
      });
      break;
    }
    default: {
      if (tryBlink(ctx, def, transform, velocity, dx, dy)) {
        tag.phase = 'recover';
        tag.phaseUntil = now + 0.35;
        tag.nextAbilityAt = now + cooldown;
      } else {
        tag.nextAbilityAt = now + 0.8;
      }
      break;
    }
  }
}

function resolveWindup(
  ctx: SimContext,
  def: BossDef,
  tag: BossTag,
  transform: Transform,
  now: number,
): void {
  switch (tag.pendingAbility) {
    case 'charge':
      tag.phase = 'charge';
      tag.phaseUntil = now + (def.chargeDuration ?? 0.55);
      tag.telegraph = 'none';
      break;
    case 'stomp': {
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.55;
      tag.nextAbilityAt =
        now + (def.stompCooldown ?? 4.5) * (tag.enraged ? 0.65 : 1);
      damagePlayerArea(
        ctx,
        tag.telegraphX,
        tag.telegraphY,
        def.stompRadius ?? 200,
        def.stompDamage ?? 30,
      );
      ctx.effects.death(tag.telegraphX, tag.telegraphY, def.accent, 30);
      ctx.effects.shockwave(
        tag.telegraphX,
        tag.telegraphY,
        def.stompRadius ?? 200,
        def.accent,
        0.65,
        7,
      );
      ctx.run.shake = Math.max(ctx.run.shake, 0.8);
      ctx.events.emit({
        type: 'bossSlam',
        x: tag.telegraphX,
        y: tag.telegraphY,
      });
      tag.telegraph = 'none';
      break;
    }
    case 'mark': {
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.4;
      tag.nextAbilityAt =
        now + (def.markCooldown ?? 5) * (tag.enraged ? 0.65 : 1);
      damagePlayerArea(
        ctx,
        tag.telegraphX,
        tag.telegraphY,
        def.markRadius ?? 120,
        def.markDamage ?? 34,
      );
      ctx.effects.death(tag.telegraphX, tag.telegraphY, def.accent, 26);
      ctx.effects.shockwave(
        tag.telegraphX,
        tag.telegraphY,
        def.markRadius ?? 120,
        def.accent,
        0.5,
        6,
      );
      ctx.run.shake = Math.max(ctx.run.shake, 0.5);
      ctx.events.emit({
        type: 'bossSlam',
        x: tag.telegraphX,
        y: tag.telegraphY,
      });
      tag.telegraph = 'none';
      break;
    }
    case 'admiralWave': {
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.5;
      tag.nextAbilityAt =
        now + (def.waveCooldown ?? 9) * (tag.enraged ? 0.65 : 1);
      damagePlayerArea(
        ctx,
        tag.telegraphX,
        tag.telegraphY,
        def.waveRadius ?? 430,
        def.waveDamage ?? 18,
      );
      applyKnockback(
        ctx,
        tag.telegraphX,
        tag.telegraphY,
        def.waveKnockback ?? 1120,
      );
      ctx.effects.death(tag.telegraphX, tag.telegraphY, def.accent, 34);
      ctx.effects.shockwave(
        tag.telegraphX,
        tag.telegraphY,
        def.waveRadius ?? 430,
        def.accent,
        0.7,
        10,
      );
      ctx.run.shake = Math.max(ctx.run.shake, 0.9);
      ctx.events.emit({
        type: 'bossSlam',
        x: tag.telegraphX,
        y: tag.telegraphY,
      });
      tag.telegraph = 'none';
      break;
    }
    case 'admiralMortar': {
      tag.phase = 'recover';
      tag.phaseUntil = now + 0.35;
      tag.nextAbilityAt =
        now + (def.mortarCooldown ?? 4.5) * (tag.enraged ? 0.65 : 1);
      const targetX = tag.targetX;
      const targetY = tag.targetY;
      const dx = targetX - transform.x;
      const dy = targetY - transform.y;
      const distance = Math.hypot(dx, dy) || 1;
      const speed = def.mortarSpeed ?? 340;
      const damage = (def.mortarDamage ?? 34) * (tag.enraged ? 1.25 : 1);
      const ttl = Math.max(0.5, distance / speed + 0.35);
      ctx.factory.createProjectile(
        transform.x + (dx / distance) * (def.radius + 6),
        transform.y + (dy / distance) * (def.radius + 6),
        (dx / distance) * speed,
        (dy / distance) * speed,
        damage,
        0,
        ttl,
        def.accent,
        7,
        def.mortarRadius ?? 135,
        damage,
        true,
        'explosive',
        'admiral',
      );
      ctx.effects.hit(transform.x, transform.y, def.accent, 10);
      ctx.events.emit({ type: 'bossVolley', x: transform.x, y: transform.y });
      tag.telegraph = 'none';
      break;
    }
    default:
      tag.phase = 'chase';
      tag.telegraph = 'none';
      break;
  }
}

function applyKnockback(
  ctx: SimContext,
  fromX: number,
  fromY: number,
  force: number,
): void {
  const player = ctx.world.get<Transform>(ctx.run.player, Comp.Transform);
  if (!player) return;
  const dx = player.x - fromX;
  const dy = player.y - fromY;
  const distance = Math.hypot(dx, dy) || 1;
  ctx.run.knockbackX = (dx / distance) * force;
  ctx.run.knockbackY = (dy / distance) * force;
  ctx.run.knockbackDuration = 0.32;
  ctx.run.knockbackUntil = ctx.run.time + 0.32;
}

function tryBlink(
  ctx: SimContext,
  def: BossDef,
  transform: Transform,
  velocity: Velocity,
  dx: number,
  dy: number,
): boolean {
  const baseAngle = Math.atan2(-dy, -dx);
  const distance = def.blinkDistance ?? 360;

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const angle = baseAngle + ctx.rng.range(-0.9, 0.9);
    const range = distance * ctx.rng.range(0.8, 1.15);
    const x = transform.x + Math.cos(angle) * range;
    const y = transform.y + Math.sin(angle) * range;
    if (ctx.city.overlaps(x, y, def.radius + 8)) continue;

    const oldX = transform.x;
    const oldY = transform.y;
    transform.x = x;
    transform.y = y;
    transform.px = x;
    transform.py = y;
    velocity.x = 0;
    velocity.y = 0;

    ctx.effects.death(oldX, oldY, def.accent, 18);
    ctx.effects.hit(x, y, def.accent, 10);
    ctx.events.emit({ type: 'bossBlink', x, y });
    return true;
  }

  return false;
}

function keepDistance(
  velocity: Velocity,
  speed: number,
  distance: number,
  dx: number,
  dy: number,
  minRange: number,
  maxRange: number,
): void {
  if (distance < minRange) {
    velocity.x = (-dx / distance) * speed;
    velocity.y = (-dy / distance) * speed;
  } else if (distance > maxRange) {
    velocity.x = (dx / distance) * speed;
    velocity.y = (dy / distance) * speed;
  } else {
    velocity.x = 0;
    velocity.y = 0;
  }
}
