import type { ClassId } from '@/core/save/ClassId';
import { createCodex, type CodexData } from '@/core/save/Codex';
import type { GameMode } from '@/core/save/GameMode';
import {
  createClassState,
  type ClassState,
} from '@/game/content/classes';
import type { BiomeId } from '@/game/city/biomes';

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';
export type WeatherKind = 'clear' | 'rain' | 'fog' | 'storm';

/**
 * XP curve. Level N is the level you currently have; the returned value is
 * the amount of XP required to reach N + 1.
 */
export function xpForLevel(level: number): number {
  return Math.floor(6 + 4 * (level - 1) + Math.pow(level, 1.55));
}

export interface RunStats {
  damageMul: number;
  cooldownMul: number;
  speedMul: number;
  amountBonus: number;
  pierceBonus: number;
  magnetMul: number;
  armor: number;
  regen: number;
  /** Multiplier applied to every heal: pickups, regen, heal zones. */
  healMul: number;
  xpMul: number;
  /** Fraction of hostile projectile damage ignored (0..0.75). */
  projectileResist: number;
  /** Chance to fire a mirrored shot with a random owned weapon (0..0.5). */
  backfireChance: number;
}

export function createStats(): RunStats {
  return {
    damageMul: 1,
    cooldownMul: 1,
    speedMul: 1,
    amountBonus: 0,
    pierceBonus: 0,
    magnetMul: 1,
    armor: 0,
    regen: 0,
    healMul: 1,
    xpMul: 1,
    projectileResist: 0,
    backfireChance: 0,
  };
}

export interface WeaponInstance {
  defId: string;
  level: number;
  timer: number;
  /** Rotation phase for radial weapons (flamethrower). */
  spin: number;
  /** Sequential-fire state (flamethrower). */
  sequenceRemaining?: number;
  sequenceIndex?: number;
  sequenceTimer?: number;
  sequenceCount?: number;
}

/**
 * Run-scoped progression state. This deliberately lives outside the ECS:
 * weapons, upgrades and meta counters are "singleton" systems, not spatial
 * entities. Keeping them here makes them trivial to serialize and test.
 */
export class RunState {
  time = 0;
  kills = 0;
  bonusGold = 0;
  bossesDefeated = 0;
  damageDealt = 0;
  damageTaken = 0;
  healingDone = 0;
  readonly timeByBiome: Record<string, number> = {};
  readonly killsByBiome: Record<string, number> = {};
  readonly xpByBiome: Record<string, number> = {};
  readonly damageByWeapon: Record<string, number> = {};
  fogKills = 0;
  nightBossKills = 0;
  level = 1;
  xp = 0;
  xpToNext = xpForLevel(2);
  pendingLevelUps = 0;
  totalXp = 0;

  /** Endgame: normal build is maxed, tasks and medals are available. */
  endgameUnlocked = false;
  medals = 0;
  medalsEarned = 0;
  completedTasks = 0;
  taskRewardPower = 1;
  readonly killsByType: Record<string, number> = {};
  readonly abilities = new Set<string>();
  readonly abilityTimers: Record<string, number> = {};
  reviveUsed = false;
  /** Rewarded revive was already spent this run. */
  adReviveUsed = false;
  /** Level-up cards were already rerolled for an ad this run. */
  rerollUsed = false;
  startingWeaponId = 'pistol';
  victory = false;
  stage = 1;
  mode: GameMode = 'normal';
  classId: ClassId = 'none';
  classState: ClassState = createClassState();

  player = 0;
  readonly weapons: WeaponInstance[] = [{ defId: 'pistol', level: 1, timer: 0, spin: 0 }];
  readonly passiveLevels = new Map<string, number>();
  readonly stats = createStats();
  readonly codex: CodexData = createCodex();
  codexDirty = false;

  constructor() {
    this.visitBiome('center');
  }

  loadCodex(data: CodexData): void {
    this.codex.weapons = { ...data.weapons };
    this.codex.enemies = { ...data.enemies };
    this.codex.biomes = [...data.biomes];
    this.codex.bosses = [...data.bosses];
    this.codex.bossesDefeated = [...data.bossesDefeated];
    this.codex.rareDrops = [...(data.rareDrops ?? [])];
    this.codexDirty = false;
    this.visitBiome('center');
  }

  discoverWeapon(defId: string, level: number): void {
    const next = Math.max(this.codex.weapons[defId] ?? 0, level);
    if (next !== this.codex.weapons[defId]) {
      this.codex.weapons[defId] = next;
      this.codexDirty = true;
    }
  }

  recordEnemyKill(defId: string): void {
    this.codex.enemies[defId] = (this.codex.enemies[defId] ?? 0) + 1;
    this.killsByBiome[this.biome] = (this.killsByBiome[this.biome] ?? 0) + 1;
    this.codexDirty = true;
  }

  visitBiome(biome: BiomeId): void {
    if (!this.codex.biomes.includes(biome)) {
      this.codex.biomes.push(biome);
      this.codexDirty = true;
    }
  }

  encounterBoss(defId: string): void {
    if (!this.codex.bosses.includes(defId)) {
      this.codex.bosses.push(defId);
      this.codexDirty = true;
    }
  }

  defeatBoss(defId: string): void {
    if (!this.codex.bossesDefeated.includes(defId)) {
      this.codex.bossesDefeated.push(defId);
      this.codexDirty = true;
    }
  }

  /** World state mirrored from WeatherDirector for rendering and HUD. */
  dayPhase: DayPhase = 'day';
  weather: WeatherKind = 'clear';
  biome: BiomeId = 'center';
  visibility = 1;
  enemySpeedMul = 1;
  enemyAttackRangeMul = 1;
  spawnRateMul = 1;
  /** Stage modifiers: fixed per stage plus one random. */
  stageModifierIds: string[] = [];
  stageSpawnMul = 1;
  stageEnemySpeedMul = 1;
  stageEnemyDamageMul = 1;
  stageEliteChance = 0;
  stageEnemyArmor = 0;
  stageWeather: WeatherKind | null = null;
  stageVisibilityMul = 1;
  /** Cemetery church aura: +10% damage and extra regeneration. */
  cemeteryAura = false;
  /** Quarantine supply drop: only distance is shown to the player. */
  supplyDrop: { x: number; y: number; expiresAt: number } | null = null;
  /** Temporary biome-event visibility multiplier (metro blackout). */
  visibilityEventMul = 1;
  visibilityEventUntil = 0;

  playerInvulnUntil = 0;
  hitFlash = 0;
  /** Last horizontal facing, 1 = right; used to flip character sprites. */
  facingX = 1;
  /** Until this time the player shows the fire pose. */
  attackUntil = 0;
  shake = 0;
  /** Development-only toggle, reset every run. */
  devInvincible = false;
  /** Druid plant zones set this until the player steps out / it expires. */
  slowUntil = 0;
  xpVacuumUntil = 0;
  slowFactor = 1;
  /** Admiral wave knockback, consumed by movementSystem. */
  knockbackX = 0;
  knockbackY = 0;
  knockbackUntil = 0;
  knockbackDuration = 1;
  /** Soft world perimeter state, updated by worldBoundsSystem. */
  edgeActive = false;
  edgeDepth = 0;
  edgeSafeDistance = 0;
  edgeDamageAt = 0;
  edgeWasActive = false;

  addXp(amount: number): void {
    const gain = amount * this.stats.xpMul;
    this.xp += gain;
    this.totalXp += gain;
    this.xpByBiome[this.biome] = (this.xpByBiome[this.biome] ?? 0) + gain;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.pendingLevelUps += 1;
      this.xpToNext = xpForLevel(this.level + 1);
    }
  }

  addKill(defId: string): void {
    this.killsByType[defId] = (this.killsByType[defId] ?? 0) + 1;
  }

  addWeaponLevel(defId: string): void {
    const existing = this.weapons.find((weapon) => weapon.defId === defId);
    if (existing) {
      existing.level += 1;
      this.discoverWeapon(defId, existing.level);
      return;
    }
    this.weapons.push({ defId, level: 1, timer: 0, spin: 0 });
    this.discoverWeapon(defId, 1);
  }

  setStartingWeapon(defId: string): void {
    this.startingWeaponId = defId;
    this.weapons.splice(0, this.weapons.length, {
      defId,
      level: 1,
      timer: 0,
      spin: 0,
    });
    this.discoverWeapon(defId, 1);
  }

  weaponLevel(defId: string): number {
    return this.weapons.find((weapon) => weapon.defId === defId)?.level ?? 0;
  }
}
