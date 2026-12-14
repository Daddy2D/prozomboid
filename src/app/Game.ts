import { AudioManager } from '@/core/audio/AudioManager';
import type { GameEvent } from '@/core/events/GameEvents';
import { Input } from '@/core/input/Input';
import { GameLoop } from '@/core/loop/GameLoop';
import type { Platform } from '@/core/platform';
import {
  RewardedOffers,
  type AdLimits,
  type AdOffer,
} from '@/game/rewards/RewardedOffers';
import {
  nextTutorialStep,
  type TutorialSignal,
  type TutorialStep,
} from '@/game/tutorial/Tutorial';
import { initialLanguage } from '@/app/initialLanguage';
import { previousUtcDateKey } from '@/core/save/Daily';
import type { GameMode } from '@/core/save/GameMode';
import { SaveStore, type SaveData } from '@/core/save/SaveStore';
import { normalizeWeekly } from '@/core/save/Weekly';
import type { GameSettings } from '@/core/settings';
import { Comp, type Health, type Transform } from '@/game/components';
import {
  newlyUnlockedAchievements,
  rankIndexForTiers,
  totalTiersUnlocked,
} from '@/game/content/achievements';
import { BOSS_BY_ID } from '@/game/content/bosses';
import { contractForWeek } from '@/game/content/contracts';
import { dailyForDate } from '@/game/content/daily';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import { META_BY_ID, metaCost, metaLevel } from '@/game/content/meta';
import { WEAPON_BY_ID } from '@/game/content/weapons';
import { Simulation } from '@/game/Simulation';
import { Camera } from '@/render/Camera';
import { Renderer } from '@/render/Renderer';
import { Ui, type RunStatsSummary } from '@/ui/Ui';

type GameState =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'levelup'
  | 'reviveOffer'
  | 'taskReward'
  | 'victory'
  | 'gameover';

/**
 * Composition root: wires input, simulation, renderer, UI and persistence.
 * Gameplay rules live in Simulation; this class only handles app-level state.
 */
export class Game {
  private readonly simulation = new Simulation();
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private readonly input = new Input();
  private readonly camera = new Camera();
  private readonly saveStore: SaveStore;
  private readonly audio = new AudioManager();
  private readonly ui: Ui;
  private readonly loop: GameLoop;
  private readonly platform: Platform;
  private readonly eventQueue: GameEvent[] = [];
  private state: GameState = 'menu';
  private gameplayActive = false;
  private pausedByPlatform = false;
  private currentStage = 1;
  private mode: GameMode = 'normal';
  private classAbilityArmed = false;
  private settings: GameSettings;
  private settingsFrom: 'menu' | 'paused' = 'menu';
  private codexSaveAt = 0;
  private lastHudUpdate = 0;
  private readonly offers: RewardedOffers;
  private lastRunGold = 0;
  private goldDoubled = false;
  private tutorialStep: TutorialStep = 'done';
  private revivePending = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, platform: Platform) {
    this.platform = platform;
    this.canvas = canvas;
    this.saveStore = new SaveStore(platform.storage);
    this.offers = new RewardedOffers(platform.ads);
    this.renderer = new Renderer(canvas);
    canvas.addEventListener('pointerdown', this.handleFieldPointer);

    let save = this.saveStore.load();
    if (!this.saveStore.hasSave()) {
      const language = initialLanguage(
        false,
        save.settings.language,
        platform.locale,
      );
      if (language !== save.settings.language) {
        save = this.saveStore.save({
          ...save,
          settings: { ...save.settings, language },
        });
      }
    }
    this.currentStage = save.stage;
    this.settings = save.settings;
    this.audio.setMuted(save.muted);
    this.audio.setVolumes(save.settings.music, save.settings.sfx);
    this.renderer.setScreenShake(save.settings.screenShake);
    this.renderer.setLanguage(save.settings.language);
    this.renderer.setFlashReduction(save.settings.flashReduction);
    this.renderer.setColorblind(save.settings.colorblind);
    this.applyQuality(save.settings);
    this.simulation.effects.setDamageNumbers(save.settings.damageNumbers);

    this.ui = new Ui(uiRoot, {
      onStart: (mode) => this.startRun(this.saveStore.load().stage, mode),
      onRestart: () => this.startRun(this.currentStage, this.mode),
      onResume: () => this.resume(),
      onChooseUpgrade: (id) => this.chooseUpgrade(id),
      onAdRevive: () => void this.handleAdRevive(),
      onAdReviveSkip: () => this.handleAdReviveSkip(),
      onAdDoubleGold: () => void this.handleAdDoubleGold(),
      onAdReroll: () => void this.handleAdReroll(),
      onAdChevron: () => void this.handleAdChevron(),
      onSkipTutorial: () => this.skipTutorial(),
      onOpenShop: () => this.openShop(),
      onCloseShop: () => this.returnToMenu(),
      onBuyMeta: (id) => this.buyMeta(id),
      onToggleAudio: () => this.toggleAudio(),
      onPause: () => this.pause(),
      onVirtualAxis: (x, y) => this.input.setVirtualAxis(x, y),
      onNextLevel: () => this.startRun(this.currentStage + 1, this.mode),
      onHardcore: () => this.startRun(this.currentStage, 'hardcore'),
      onLightReplay: () => this.startRun(this.currentStage, 'light'),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
      onSettingsChange: (settings) => this.changeSettings(settings),
      onOpenCodex: () => this.openCodex(),
      onCloseCodex: () => this.closeCodex(),
      onOpenAchievements: () => this.openAchievements(),
      onCloseAchievements: () => this.closeAchievements(),
      onOpenDaily: () => this.openDaily(),
      onCloseDaily: () => this.closeDaily(),
      onClaimDaily: (taskId) => this.claimDaily(taskId),
      onToggleContract: (active) => this.toggleWeeklyContract(active),
      onSelectTitle: (index) => this.selectTitle(index),
      onExitToMenu: () => this.exitToMenu(),
      onResetProgress: () => this.resetProgress(),
      onOpenClasses: () => this.openClasses(),
      onCloseClasses: () => this.closeClasses(),
      onSelectClass: (id) => this.selectClass(id),
      onToggleAbility: () => this.toggleAbilityArmed(),
    });

    this.ui.setLanguage(save.settings.language);
    this.ui.setMuted(save.muted);
    this.ui.setUiScale(save.settings.uiScale);
    this.ui.setColorblind(save.settings.colorblind);
    this.ui.showMenu(save);
    this.refreshDailyReminder();
    this.platform.onPause(this.handlePlatformPause);
    this.platform.onResume(this.handlePlatformResume);

    this.loop = new GameLoop(
      (dt) => this.update(dt),
      (alpha) => this.render(alpha),
    );
    this.loop.start();
  }

  private startRun(stage = 1, mode: GameMode = 'normal'): void {
    this.audio.unlock();
    this.ui.resetMessageLog();

    const save = this.saveStore.load();
    const classId = save.classId;
    if (classId !== 'none' && save.chevrons < 3) {
      this.ui.showToast(this.ui.translate('toast.needChevrons'), 'danger');
      return;
    }
    if (classId !== 'none') this.saveStore.spendChevrons(3);
    const bankedMedals = this.saveStore.takeMedals();
    const weekly = normalizeWeekly(save.weekly);
    const contract =
      weekly.active && !weekly.claimed ? contractForWeek() : null;
    this.currentStage = Math.max(1, Math.floor(stage));
    this.mode = mode;
    this.classAbilityArmed = false;
    this.simulation.start(
      (Math.random() * 0xffffffff) >>> 0,
      save.meta,
      {
        stage: this.currentStage,
        mode,
        codex: save.codex,
        classId,
        contractModifierIds: contract?.modifierIds,
      },
    );
    this.simulation.run.medals += bankedMedals;
    this.simulation.effects.setDamageNumbers(this.settings.damageNumbers);
    this.applyQuality(this.settings);
    this.codexSaveAt = 0;
    this.refreshDailyReminder();
    this.state = 'playing';

    const transform = this.simulation.world.get<Transform>(
      this.simulation.run.player,
      Comp.Transform,
    );
    if (transform) {
      this.camera.snap(transform.x, transform.y);
      this.audio.setListener(transform.x, transform.y);
    }

    this.ui.showPlaying();
    this.beginTutorial();
    const starter = WEAPON_BY_ID.get(this.simulation.run.startingWeaponId);
    if (starter) {
      const modifiers = this.simulation.run.stageModifierIds
        .map((id) => this.ui.translate(`stage.${id}`))
        .join(' + ');
      this.ui.showToast(
        this.ui.translate(
          mode === 'light' ? 'toast.startRunLight' : 'toast.startRun',
          {
            weapon: this.ui.contentName(`weapon:${starter.id}`, starter.name),
            modifiers,
          },
        ),
        'reward',
      );
    }
    this.setGameplay(true);
    this.audio.resume();
    this.audio.playMusic('in_game');
    this.input.endFrame();
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.pausedByPlatform = false;
    this.ui.hideOverlays();
    this.setGameplay(true);
    this.audio.resume();
    this.input.endFrame();
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.persistCodex();
    this.classAbilityArmed = false;
    this.ui.setAbilityArmed(false);
    this.state = 'paused';
    this.ui.showPause(this.simulation.run.biome);
    this.setGameplay(false);
    this.audio.suspend();
    this.input.endFrame();
  }

  private openShop(): void {
    if (this.state !== 'menu') return;
    this.audio.unlock();
    this.audio.playMusic('menu');
    this.ui.showShop(this.saveStore.load());
  }

  private openClasses(): void {
    if (this.state !== 'menu') return;
    this.audio.unlock();
    this.audio.playMusic('menu');
    this.ui.showClasses(this.saveStore.load(), this.canOffer('chevron'));
  }

  private closeClasses(): void {
    if (this.state !== 'menu') return;
    this.ui.showMenu(this.saveStore.load());
  }

  private selectClass(id: Parameters<SaveStore['setClass']>[0]): void {
    if (this.state !== 'menu') return;
    this.saveStore.setClass(id);
    this.ui.showClasses(this.saveStore.load());
  }

  private openCodex(): void {
    if (this.state !== 'menu') return;
    this.audio.unlock();
    this.audio.playMusic('menu');
    const save = this.saveStore.load();
    this.ui.showCodex(save.codex, 'general');
  }

  private closeCodex(): void {
    if (this.state !== 'menu') return;
    this.ui.showMenu(this.saveStore.load());
  }

  private openAchievements(): void {
    if (this.state !== 'menu') return;
    this.audio.unlock();
    this.audio.playMusic('menu');
    this.ui.showAchievements(this.saveStore.load(), 'all');
  }

  private closeAchievements(): void {
    if (this.state !== 'menu') return;
    this.ui.showMenu(this.saveStore.load());
  }

  private openDaily(): void {
    if (this.state === 'playing') this.pause();
    if (this.state !== 'menu' && this.state !== 'paused') return;
    if (this.state === 'menu') {
      this.audio.unlock();
      this.audio.playMusic('menu');
    }
    this.refreshDailyReminder();
    this.ui.showDaily(this.saveStore.load());
  }

  private closeDaily(): void {
    if (this.state === 'paused') {
      this.ui.showPause(this.simulation.run.biome);
      return;
    }
    if (this.state !== 'menu') return;
    this.ui.showMenu(this.saveStore.load());
  }

  private selectTitle(index: number): void {
    if (this.state !== 'menu') return;
    this.saveStore.setTitle(index);
    this.ui.showAchievements(this.saveStore.load());
  }

  private exitToMenu(): void {
    if (this.state !== 'paused') return;
    if (this.simulation.run.codexDirty) this.persistCodex();
    this.state = 'menu';
    this.pausedByPlatform = false;
    this.ui.showMenu(this.saveStore.load());
    this.refreshDailyReminder();
    this.setGameplay(false);
    this.audio.stopMusic();
    this.audio.unlock();
    this.audio.resume();
    this.audio.playMusic('menu');
    this.input.endFrame();
  }

  private resetProgress(): void {
    const save = this.saveStore.resetProgress();
    this.currentStage = 1;
    this.mode = 'normal';
    this.pausedByPlatform = false;
    this.simulation.run.codexDirty = false;
    this.state = 'menu';
    this.settings = save.settings;
    this.ui.setMuted(save.muted);
    this.ui.showMenu(save);
    this.refreshDailyReminder();
    this.setGameplay(false);
    this.audio.stopMusic();
    this.audio.unlock();
    this.audio.resume();
    this.audio.playMusic('menu');
    this.ui.showToast(this.ui.translate('toast.progressReset'), 'reward');
    this.input.endFrame();
  }

  private openSettings(): void {
    if (this.state === 'menu') {
      this.settingsFrom = 'menu';
    } else if (this.state === 'paused') {
      this.settingsFrom = 'paused';
    } else {
      return;
    }
    if (this.settingsFrom === 'menu') {
      this.audio.unlock();
      this.audio.playMusic('menu');
    }
    this.ui.showSettings(this.settings);
  }

  private closeSettings(): void {
    if (this.settingsFrom === 'paused') {
      this.ui.showPause(this.simulation.run.biome);
    } else {
      this.ui.showMenu(this.saveStore.load());
    }
  }

  private changeSettings(settings: GameSettings): void {
    const languageChanged = settings.language !== this.settings.language;
    this.settings = settings;
    this.saveStore.updateSettings(settings);
    this.audio.setVolumes(settings.music, settings.sfx);
    this.renderer.setScreenShake(settings.screenShake);
    this.renderer.setLanguage(settings.language);
    this.renderer.setFlashReduction(settings.flashReduction);
    this.renderer.setColorblind(settings.colorblind);
    this.applyQuality(settings);
    this.simulation.effects.setDamageNumbers(settings.damageNumbers);
    this.ui.setUiScale(settings.uiScale);
    this.ui.setColorblind(settings.colorblind);
    if (languageChanged) this.ui.setLanguage(settings.language);
  }

  private applyQuality(settings: GameSettings): void {
    this.renderer.setQuality(settings.quality);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.quality = settings.quality;
    }
    const density =
      settings.quality === 'low'
        ? settings.particleDensity * 0.5
        : settings.particleDensity;
    this.simulation.effects.setParticleDensity(density);
  }

  private returnToMenu(): void {
    if (
      this.state !== 'menu' &&
      this.state !== 'gameover' &&
      this.state !== 'victory'
    ) {
      return;
    }
    const fromMenu = this.state === 'menu';
    if (this.simulation.run.codexDirty) this.persistCodex();
    this.state = 'menu';
    this.pausedByPlatform = false;
    this.ui.showMenu(this.saveStore.load());
    this.refreshDailyReminder();
    this.setGameplay(false);
    if (!fromMenu) {
      this.audio.stopMusic();
      this.audio.unlock();
      this.audio.resume();
      this.audio.playMusic('menu');
    }
    this.input.endFrame();
  }

  private setGameplay(active: boolean): void {
    if (this.gameplayActive === active) return;
    this.gameplayActive = active;
    if (active) this.platform.gameplayStart();
    else this.platform.gameplayStop();
  }

  private readonly handlePlatformPause = (): void => {
    if (this.state === 'playing') {
      this.pausedByPlatform = true;
      this.pause();
    } else {
      this.setGameplay(false);
    }
  };

  private readonly handlePlatformResume = (): void => {
    if (this.pausedByPlatform && this.state === 'paused') {
      this.resume();
    }
  };

  private buyMeta(id: string): void {
    const def = META_BY_ID.get(id);
    if (!def) return;

    const save = this.saveStore.load();
    const level = metaLevel(save.meta, id);
    const next = this.saveStore.buyMeta(id, metaCost(def, level), def.maxLevel);
    if (next) this.ui.showShop(next);
  }

  private toggleAudio(): void {
    this.audio.unlock();
    if (this.state === 'menu') this.audio.playMusic('menu');
    const next = this.saveStore.setMuted(!this.audio.isMuted);
    this.audio.setMuted(next.muted);
    this.ui.setMuted(next.muted);
  }

  // ------------------------------------------------------------------ dev
  devGrantLevel(): void {
    this.simulation.devGrantLevel();
  }

  devSetInvincible(enabled: boolean): void {
    this.simulation.devSetInvincible(enabled);
  }

  devSpawnBoss(defId: string): void {
    this.simulation.devSpawnBoss(defId);
  }

  devUnlockEndgame(): void {
    this.simulation.devUnlockEndgame();
  }

  devAddMedals(amount: number): void {
    this.simulation.devAddMedals(amount);
  }

  devState(): { invincible: boolean; level: number; phase: string } {
    return {
      invincible: this.simulation.run.devInvincible,
      level: this.simulation.run.level,
      phase: this.simulation.phase,
    };
  }

  private chooseUpgrade(id: string): void {
    if (this.state === 'taskReward') {
      this.simulation.chooseTaskReward(id);
      if (this.simulation.phase === 'taskReward') return;
      this.state = 'playing';
      this.ui.hideOverlays();
      this.setGameplay(true);
      this.audio.resume();
      return;
    }

    if (this.state !== 'levelup') return;

    const offer = this.simulation.pendingOffers.find(
      (candidate) => candidate.def.id === id,
    );
    this.simulation.chooseUpgrade(id);

    if (offer?.def.kind === 'weapon' && offer.currentLevel === 0) {
      const weaponId = offer.def.id.replace(/^weapon:/, '');
      this.ui.showToast(
        this.ui.translate('toast.newWeapon', {
          weapon: this.ui.contentName(
            `weapon:${weaponId}`,
            offer.def.name,
          ),
        }),
        'reward',
      );
    }

    if (offer?.def.kind === 'evolution') {
      const transform = this.simulation.world.get<Transform>(
        this.simulation.run.player,
        Comp.Transform,
      );
      if (transform) {
        this.simulation.effects.shockwave(
          transform.x,
          transform.y,
          190,
          '#d8a544',
          0.8,
          6,
        );
        this.simulation.effects.text(
          transform.x,
          transform.y - 52,
          this.ui.translate('levelup.evolution'),
          '#d8a544',
          18,
        );
      }
      this.ui.showToast(
        this.ui.translate('toast.evolution', {
          weapon: this.ui.contentName(offer.def.id, offer.def.name),
        }),
        'reward',
      );
    }

    if (this.simulation.phase === 'levelup') {
      this.ui.showLevelUp(this.simulation.pendingOffers, this.simulation.run.level);
      this.setGameplay(false);
      return;
    }

    this.state = 'playing';
    this.ui.hideOverlays();
    this.setGameplay(true);
    this.audio.resume();
  }

  private readonly handleFieldPointer = (event: PointerEvent): void => {
    if (event.button !== 0 || this.state !== 'playing') return;
    if (!this.classAbilityArmed) return;
    if (this.simulation.run.classId === 'none') return;

    const rect = this.canvas.getBoundingClientRect();
    const worldX =
      this.camera.x +
      (event.clientX - rect.left - rect.width / 2) / this.camera.zoom;
    const worldY =
      this.camera.y +
      (event.clientY - rect.top - rect.height / 2) / this.camera.zoom;
    const result = this.simulation.useClassAbility(worldX, worldY);
    if (result === 'cast') {
      this.classAbilityArmed = false;
      this.ui.setAbilityArmed(false);
    } else if (result === 'pending') {
      this.classAbilityArmed = true;
    }
    event.preventDefault();
  };

  private toggleAbilityArmed(): void {
    if (this.runClassId() === 'none') return;
    if (!this.simulation.classHud.ready && !this.classAbilityArmed) return;
    this.classAbilityArmed = !this.classAbilityArmed;
    this.ui.setAbilityArmed(this.classAbilityArmed);
  }

  private runClassId() {
    return this.simulation.run.classId;
  }

  private update(dt: number): void {
    if (this.state === 'playing') this.audio.updateMusic(dt);
    if (this.input.takePressed('KeyM')) this.toggleAudio();
    if (
      this.state === 'playing' &&
      this.input.takePressed('KeyQ')
    ) {
      this.toggleAbilityArmed();
    }

    if (this.input.takePressed('Escape')) {
      if (this.state === 'playing') {
        this.pause();
      } else if (this.state === 'paused') {
        this.resume();
      }
    }

    if (this.state === 'playing') {
      const axis = this.input.axis();
      if (axis.x !== 0 || axis.y !== 0) this.signalTutorial('moved');
      const spawnRadius = this.renderer.getViewRadius(this.camera.zoom) + 150;
      this.simulation.update(dt, axis.x, axis.y, spawnRadius);
      if (
        this.simulation.run.codexDirty &&
        this.simulation.run.time >= this.codexSaveAt
      ) {
        this.persistCodex();
        this.codexSaveAt = this.simulation.run.time + 4;
      }

      this.simulation.events.drain(this.eventQueue);
      for (const event of this.eventQueue) {
        if (event.type === 'shoot') {
          this.simulation.run.attackUntil = this.simulation.run.time + 0.18;
        }
        if (event.type === 'pickup') {
          this.signalTutorial('picked');
          if (event.x !== undefined && event.y !== undefined) {
            this.simulation.effects.pickupBurst(event.x, event.y);
          }
        }
        if (event.type === 'hit') {
          if (event.x !== undefined && event.y !== undefined) {
            const player = this.simulation.world.get<Transform>(
              this.simulation.run.player,
              Comp.Transform,
            );
            this.simulation.effects.gunHit(
              event.x,
              event.y,
              player ? event.x < player.x : false,
            );
          }
        }
        if (event.type === 'kill') {
          if (event.x !== undefined && event.y !== undefined) {
            this.simulation.effects.deathPoof(event.x, event.y);
          }
        }
        if (event.type === 'heal') {
          if (event.x !== undefined && event.y !== undefined) {
            this.simulation.effects.healBurst(event.x, event.y);
          }
        }
        if (event.type === 'explosion') {
          if (event.x !== undefined && event.y !== undefined) {
            this.simulation.effects.bigPow(event.x, event.y);
          }
        }
        if (event.type === 'bossSpawn') this.audio.playMusic('boss');
        if (event.type === 'bossReward') {
          this.saveStore.addChevron();
        }
        if (
          event.type === 'bossReward' &&
          !this.simulation.run.victory
        ) {
          this.audio.playMusic('in_game');
        }

        if (
          (event.type === 'weatherChange' ||
            event.type === 'dayPhase' ||
            event.type === 'biomeChange') &&
          event.variant
        ) {
          if (event.type === 'weatherChange') {
            this.ui.showToast(
              this.ui.translate('toast.weather', {
                weather: this.ui.translate(`weather.${event.variant}`),
              }),
              'info',
            );
          } else if (event.type === 'dayPhase') {
            this.ui.showToast(
              this.ui.translate('toast.day', {
                phase: this.ui.translate(`day.${event.variant}`),
              }),
              'info',
            );
          } else {
            this.ui.showToast(
              this.ui.translate('toast.biome', {
                biome: this.ui.translate(`biome.${event.variant}`),
              }),
              'info',
            );
          }
          continue;
        }

        if (event.type === 'edgeWarning') {
          this.ui.showToast(
            this.ui.translate('toast.edgeWarning'),
            'danger',
          );
          continue;
        }

        if (this.settings.language !== 'ru') {
          if (event.type === 'revive') {
            this.ui.showToast(this.ui.translate('toast.revive'), 'reward');
            continue;
          }
          if (event.type === 'endgameUnlocked') {
            this.ui.showToast(
              this.ui.translate('toast.endgameUnlocked'),
              'info',
            );
            continue;
          }
          if (event.type === 'auraGained') {
            this.ui.showToast(this.ui.translate('toast.aura'), 'reward');
            continue;
          }
          if (event.type === 'biomeEvent' && event.variant) {
            this.ui.showToast(
              this.ui.translate(`toast.biomeEvent.${event.variant}`),
              'info',
            );
            continue;
          }
        }

        if (this.settings.language !== 'ru' && event.variant) {
          if (event.type === 'metroWarning') {
            this.ui.showToast(
              this.ui.translate('toast.trainWarning', {
                direction: this.ui.translate(`train.${event.variant}`),
              }),
              'danger',
            );
            continue;
          }

          if (
            event.type === 'bossSpawn' ||
            event.type === 'bossAggro' ||
            event.type === 'bossEnrage' ||
            event.type === 'bossReward'
          ) {
            const def = BOSS_BY_ID.get(event.variant);
            const name = this.ui.contentName(
              `boss:${event.variant}`,
              def?.name ?? event.variant,
            );
            if (event.type === 'bossSpawn') {
              this.ui.showToast(
                this.ui.translate('toast.bossSpawn', {
                  name,
                  biome: this.ui.translate(`biome.${def?.biome ?? 'center'}`),
                }),
                'danger',
              );
            } else if (event.type === 'bossReward') {
              const gold = this.mode === 'light' ? 0 : (def?.reward.gold ?? 0);
              this.ui.showToast(
                this.ui.translate(
                  gold > 0 ? 'toast.bossReward' : 'toast.bossRewardNoGold',
                  { name, gold },
                ),
                'reward',
              );
            } else {
              this.ui.showToast(
                this.ui.translate(
                  event.type === 'bossEnrage'
                    ? 'toast.bossEnrage'
                    : 'toast.bossAggro',
                  { name },
                ),
                event.type === 'bossEnrage' ? 'reward' : 'danger',
              );
            }
            continue;
          }

          if (event.type === 'enemyNew') {
            const def = ENEMY_BY_ID.get(event.variant);
            this.ui.showToast(
              this.ui.translate('toast.enemyNew', {
                name: this.ui.contentName(
                  `enemy:${event.variant}`,
                  def?.name ?? event.variant,
                ),
              }),
              'info',
            );
            continue;
          }

          if (
            event.type === 'taskStarted' ||
            event.type === 'taskCompleted'
          ) {
            const name = this.ui.contentName(
              `task:${event.variant}`,
              event.variant,
            );
            this.ui.showToast(
              this.ui.translate(
                event.type === 'taskStarted'
                  ? 'toast.taskStarted'
                  : 'toast.taskCompleted',
                { task: name },
              ),
              event.type === 'taskCompleted' ? 'reward' : 'info',
            );
            continue;
          }
        }

        if (event.type === 'bossPhase2' || event.type === 'bossPhase3') {
          const key =
            event.type === 'bossPhase3'
              ? 'toast.bossPhase3'
              : 'toast.bossPhase2';
          const name = event.variant
            ? this.ui.contentName(
                `boss:${event.variant}`,
                BOSS_BY_ID.get(event.variant)?.name ?? event.variant,
              )
            : '';
          this.ui.showToast(
            this.settings.language === 'ru' && event.message
              ? event.message
              : this.ui.translate(key, { name }),
            'danger',
          );
          continue;
        }

        if (
          event.type === 'rareDropSpawn' ||
          event.type === 'rareDropReady' ||
          event.type === 'rareDropCollected'
        ) {
          const key =
            event.type === 'rareDropSpawn'
              ? 'toast.rareDropSpawn'
              : event.type === 'rareDropReady'
                ? 'toast.rareDropReady'
                : 'toast.rareDropCollected';
          this.ui.showToast(
            this.settings.language === 'ru' && event.message
              ? event.message
              : this.ui.translate(key),
            event.type === 'rareDropCollected' ? 'reward' : 'info',
          );
          continue;
        }

        if (!event.message) continue;
        if (
          event.type !== 'bossSpawn' &&
          event.type !== 'bossAggro' &&
          event.type !== 'bossEnrage' &&
          event.type !== 'bossReward' &&
          event.type !== 'enemyNew' &&
          event.type !== 'endgameUnlocked' &&
          event.type !== 'taskStarted' &&
          event.type !== 'taskCompleted' &&
          event.type !== 'revive' &&
          event.type !== 'metroWarning' &&
          event.type !== 'auraGained' &&
          event.type !== 'biomeEvent'
        ) {
          continue;
        }
        const kind =
          event.type === 'bossReward' ||
          event.type === 'taskCompleted' ||
          event.type === 'revive' ||
          event.type === 'auraGained'
            ? 'reward'
            : event.type === 'enemyNew' ||
                event.type === 'taskStarted' ||
                event.type === 'endgameUnlocked'
              ? 'info'
              : 'danger';
        this.ui.showToast(event.message, kind);
      }
      this.audio.handle(this.eventQueue);

      const transform = this.simulation.world.get<Transform>(
        this.simulation.run.player,
        Comp.Transform,
      );
      if (transform) {
        this.camera.follow(transform.x, transform.y, dt);
        this.audio.setListener(transform.x, transform.y);
      }

      if (this.simulation.phase === 'levelup') {
        this.signalTutorial('levelup');
        this.state = 'levelup';
        this.ui.showLevelUp(
          this.simulation.pendingOffers,
          this.simulation.run.level,
          'levelup',
          this.canOffer('reroll'),
        );
        this.setGameplay(false);
      } else if (this.simulation.phase === 'taskReward') {
        this.state = 'taskReward';
        this.ui.showTaskReward(this.simulation.pendingTaskOffers);
        this.setGameplay(false);
      } else if (this.simulation.phase === 'victory') {
        this.finishVictory();
      } else if (this.simulation.phase === 'dead') {
        if (this.canOffer('revive')) {
          this.state = 'reviveOffer';
          this.setGameplay(false);
          this.ui.showReviveOffer();
        } else {
          this.finishRun();
        }
      }
    }

    this.input.endFrame();
  }

  private persistCodex(): void {
    this.saveStore.mergeCodex(this.simulation.run.codex);
    this.simulation.run.codexDirty = false;
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private adLimits(): AdLimits {
    const save = this.saveStore.load();
    const run = this.simulation.run;
    return {
      earnedGold: this.lastRunGold,
      goldDoubled: this.goldDoubled,
      rerollUsed: run.rerollUsed,
      adReviveUsed: run.adReviveUsed,
      secondWindReady: run.abilities.has('revive') && !run.reviveUsed,
      chevrons: save.chevrons,
      lastChevronDate: save.lastAdChevronDate,
    };
  }

  private canOffer(offer: AdOffer): boolean {
    return this.offers.canOffer(offer, this.adLimits(), this.today());
  }

  private async handleAdRevive(): Promise<void> {
    if (this.state !== 'reviveOffer' || this.revivePending) return;
    this.revivePending = true;
    this.ui.setRevivePending(true);

    let rewarded = false;
    try {
      rewarded = await this.offers.claim('revive');
    } finally {
      this.revivePending = false;
      this.ui.setRevivePending(false);
    }

    // The player may have closed the offer or restarted while the ad loaded.
    if (this.state !== 'reviveOffer') return;
    if (!rewarded) {
      this.finishRun();
      return;
    }
    this.simulation.revivePlayer();
    if (this.simulation.phase !== 'running') {
      this.finishRun();
      return;
    }
    this.state = 'playing';
    this.ui.showPlaying();
    this.setGameplay(true);
    this.audio.playMusic('in_game');
  }

  private handleAdReviveSkip(): void {
    if (this.state !== 'reviveOffer') return;
    this.finishRun();
  }

  private beginTutorial(): void {
    const save = this.saveStore.load();
    this.tutorialStep = save.tutorialDone ? 'done' : 'move';
    if (this.tutorialStep === 'move') {
      this.ui.showTutorialHint(this.ui.translate('tutorial.move'));
    } else {
      this.ui.hideTutorialHint();
    }
  }

  private signalTutorial(signal: TutorialSignal): void {
    if (this.tutorialStep === 'done') return;
    const next = nextTutorialStep(this.tutorialStep, signal);
    if (next === this.tutorialStep) return;
    this.tutorialStep = next;
    if (next === 'done') {
      this.saveStore.setTutorialDone();
      this.ui.hideTutorialHint();
      return;
    }
    this.ui.showTutorialHint(this.ui.translate(`tutorial.${next}`));
  }

  private skipTutorial(): void {
    this.tutorialStep = 'done';
    this.saveStore.setTutorialDone();
    this.ui.hideTutorialHint();
  }

  private async handleAdDoubleGold(): Promise<void> {
    if (!(await this.offers.claim('doubleGold'))) {
      this.ui.showToast(this.ui.translate('toast.adUnavailable'), 'danger');
      return;
    }
    if (this.state !== 'gameover') return;
    this.goldDoubled = true;
    const run = this.simulation.run;
    const saved = this.saveStore.addGold(this.lastRunGold, run.time, run.kills);
    this.ui.updateGameOverGold(saved.gold, this.lastRunGold * 2);
    this.ui.hideAdOffer('doubleGold');
  }

  private async handleAdReroll(): Promise<void> {
    if (!(await this.offers.claim('reroll'))) {
      this.ui.showToast(this.ui.translate('toast.adUnavailable'), 'danger');
      return;
    }
    if (!this.simulation.rerollOffers()) return;
    this.ui.showLevelUp(
      this.simulation.pendingOffers,
      this.simulation.run.level,
      'levelup',
      this.canOffer('reroll'),
    );
  }

  private async handleAdChevron(): Promise<void> {
    if (!(await this.offers.claim('chevron'))) {
      this.ui.showToast(this.ui.translate('toast.adUnavailable'), 'danger');
      return;
    }
    if (this.state !== 'menu') return;
    const save = this.saveStore.grantAdChevron(this.today());
    this.ui.showClasses(save, this.canOffer('chevron'));
  }

  private finishRun(): void {
    if (this.state === 'gameover' || this.state === 'victory') return;
    this.goldDoubled = false;
    const beforeAchievements = this.saveStore.load();
    const run = this.simulation.run;
    const earned =
      this.mode === 'light'
        ? 0
        : Math.floor(run.kills / 4) +
          Math.floor(run.time / 30) +
          run.bonusGold;
    this.saveStore.addGold(
      earned,
      this.mode === 'light' ? 0 : run.time,
      this.mode === 'light' ? 0 : run.kills,
    );
    this.lastRunGold = earned;
    this.persistCodex();
    const saved = this.updateDailyProgress();
    this.notifyAchievements(beforeAchievements, saved);
    this.refreshDailyReminder();
    if (this.mode !== 'light') {
      this.platform.services.leaderboards.submit(
        'best_time',
        Math.floor(run.time),
      );
      this.platform.services.leaderboards.submit('best_kills', run.kills);
    }
    this.ui.setRunStats(this.captureRunStats(earned));

    this.state = 'gameover';
    this.setGameplay(false);
    this.audio.stopMusic();
    this.audio.playStinger('lose');
    this.ui.showGameOver({
      time: run.time,
      kills: run.kills,
      level: run.level,
      earned,
      totalGold: saved.gold,
      bestTime: saved.bestTime,
      bestKills: saved.bestKills,
    }, this.canOffer('doubleGold'));
  }

  private finishVictory(): void {
    const beforeAchievements = this.saveStore.load();
    const run = this.simulation.run;
    const earned =
      this.mode === 'light'
        ? 0
        : Math.floor(run.kills / 4) +
          Math.floor(run.time / 30) +
          run.bonusGold;
    this.saveStore.addGold(
      earned,
      this.mode === 'light' ? 0 : run.time,
      this.mode === 'light' ? 0 : run.kills,
    );
    const weekly = normalizeWeekly(this.saveStore.load().weekly);
    if (weekly.active && !weekly.claimed) {
      const contract = contractForWeek();
      this.saveStore.completeWeeklyContract(
        contract.rewardGold,
        contract.rewardMedals,
      );
      this.ui.showToast(
        this.ui.translate('toast.contractComplete', {
          name: this.ui.contentName(
            `contract:${contract.id}`,
            contract.name,
          ),
          gold: contract.rewardGold,
          medals: contract.rewardMedals,
        }),
        'reward',
      );
    }
    const saved = this.saveStore.recordVictory(
      this.currentStage,
      this.mode,
    );
    this.persistCodex();
    const afterAchievements = this.updateDailyProgress();
    this.notifyAchievements(beforeAchievements, afterAchievements);
    this.refreshDailyReminder();
    if (this.mode === 'normal') {
      this.platform.services.leaderboards.submit('stage', this.currentStage);
    }
    if (this.mode === 'hardcore') {
      this.platform.services.leaderboards.submit(
        'hardcore_stage',
        this.currentStage,
      );
    }
    if (this.mode === 'light') {
      this.platform.services.leaderboards.submit(
        'light_stage',
        this.currentStage,
      );
    }
    if (this.mode !== 'light') {
      this.platform.services.leaderboards.submit('best_kills', run.kills);
    }
    this.ui.setRunStats(this.captureRunStats(earned));
    this.state = 'victory';
    this.setGameplay(false);
    this.audio.stopMusic();
    this.audio.playStinger('win');
    this.ui.showVictory({
      stage: this.currentStage,
      mode: this.mode,
      time: run.time,
      kills: run.kills,
      level: run.level,
      bosses: run.bossesDefeated,
      hardcoreUnlocked: saved.hardcoreUnlocked,
    });
  }

  private updateDailyProgress() {
    const run = this.simulation.run;
    const save = this.saveStore.load();
    const tasks = dailyForDate(save.daily.date);
    const progress = { ...save.daily.progress };
    const lightTasks = new Set(save.daily.lightTasks);

    for (const task of tasks) {
      if (save.daily.claimed.includes(task.id)) continue;
      const before = progress[task.id] ?? 0;
      const gain =
        task.metric === 'kills'
          ? run.killsByBiome[task.biome] ?? 0
          : run.xpByBiome[task.biome] ?? 0;
      progress[task.id] = before + Math.floor(gain);
      if (
        run.mode === 'light' &&
        before < task.target &&
        progress[task.id] >= task.target
      ) {
        lightTasks.add(task.id);
      }
    }

    const biomeTime = { ...save.biomeTime };
    for (const [biome, value] of Object.entries(run.timeByBiome)) {
      biomeTime[biome] = (biomeTime[biome] ?? 0) + value;
    }

    const weaponDamage = { ...save.weaponDamage };
    for (const [weapon, value] of Object.entries(run.damageByWeapon)) {
      weaponDamage[weapon] = (weaponDamage[weapon] ?? 0) + value;
    }

    return this.saveStore.save({
      ...save,
      daily: { ...save.daily, progress, lightTasks: [...lightTasks] },
      totalMedalsEarned:
        save.totalMedalsEarned + run.medalsEarned,
      tasksCompleted: save.tasksCompleted + run.completedTasks,
      biomeTime,
      weaponDamage,
      nightBossKills: save.nightBossKills + run.nightBossKills,
      fogKills: save.fogKills + run.fogKills,
    });
  }

  private toggleWeeklyContract(active: boolean): void {
    const save = this.saveStore.setWeeklyActive(active);
    this.ui.showDaily(save);
  }

  private claimDaily(taskId: string): void {
    const save = this.saveStore.load();
    const task = dailyForDate(save.daily.date).find(
      (candidate) => candidate.id === taskId,
    );
    if (!task || save.daily.claimed.includes(task.id)) return;
    if ((save.daily.progress[task.id] ?? 0) < task.target) return;
    const gold = save.daily.lightTasks.includes(task.id) ? 0 : task.gold;

    let dailyStreak = save.dailyStreak;
    let lastDailyClaimDate = save.lastDailyClaimDate;
    if (save.daily.date !== lastDailyClaimDate) {
      dailyStreak =
        lastDailyClaimDate === previousUtcDateKey()
          ? dailyStreak + 1
          : 1;
      lastDailyClaimDate = save.daily.date;
    }

    const next = this.saveStore.save({
      ...save,
      gold: save.gold + gold,
      medals: save.medals + task.medals,
      totalGoldEarned: save.totalGoldEarned + gold,
      totalMedalsEarned: save.totalMedalsEarned + task.medals,
      dailyStreak,
      lastDailyClaimDate,
      daily: {
        ...save.daily,
        claimed: [...save.daily.claimed, task.id],
      },
    });

    this.notifyAchievements(save, next);
    this.ui.showDaily(next);
    this.ui.playDailyReward(gold, task.medals);
    this.refreshDailyReminder();
    this.ui.showToast(
      this.ui.translate(
        gold > 0 ? 'toast.dailyClaimed' : 'toast.dailyClaimedMedals',
        { gold, medals: task.medals },
      ),
      'reward',
    );
  }

  private refreshDailyReminder(): void {
    const save = this.saveStore.load();
    const ready = dailyForDate(save.daily.date).filter(
      (task) =>
        !save.daily.claimed.includes(task.id) &&
        (save.daily.progress[task.id] ?? 0) >= task.target,
    ).length;
    this.ui.setDailyReady(ready);
  }

  private notifyAchievements(before: SaveData, after: SaveData): void {
    const unlocks = newlyUnlockedAchievements(before, after);
    for (const unlock of unlocks) {
      this.platform.services.achievements.unlock(unlock.achievement.id);
    }
    const oldRank = rankIndexForTiers(totalTiersUnlocked(before));
    const newRank = rankIndexForTiers(totalTiersUnlocked(after));
    this.ui.showAchievementUnlocks(
      unlocks,
      newRank > oldRank ? newRank : undefined,
    );
  }

  private captureRunStats(earned: number): RunStatsSummary {
    const run = this.simulation.run;
    return {
      time: run.time,
      kills: run.kills,
      level: run.level,
      bosses: run.bossesDefeated,
      goldEarned: earned,
      damageDealt: run.damageDealt,
      damageTaken: run.damageTaken,
      healingDone: run.healingDone,
      timeByBiome: { ...run.timeByBiome },
      killsByBiome: { ...run.killsByBiome },
      xpByBiome: { ...run.xpByBiome },
      killsByType: { ...run.killsByType },
      weapons: run.weapons.map((weapon) => ({
        id: weapon.defId,
        level: weapon.level,
      })),
    };
  }

  private render(alpha: number): void {
    const run = this.simulation.run;
    const health = this.simulation.world.get<Health>(run.player, Comp.Health) ?? null;
    const playerTransform = this.simulation.world.get<Transform>(
      run.player,
      Comp.Transform,
    );

    this.renderer.render(
      this.simulation.world,
      run,
      this.simulation.effects,
      this.simulation.city,
      this.simulation.metroSnapshot,
      this.simulation.rareDropHud,
      this.camera,
      alpha,
      this.state === 'menu',
    );

    if (
      this.state !== 'menu' &&
      this.state !== 'gameover' &&
      this.state !== 'victory'
    ) {
      const now = performance.now();
      if (now - this.lastHudUpdate < 66) return;
      this.lastHudUpdate = now;
      this.ui.updateHud(run, health);
      this.ui.updateClassAbility(
        this.simulation.classHud,
        this.classAbilityArmed,
      );
      if (playerTransform) {
        this.ui.updateSupply(
          run.supplyDrop,
          playerTransform.x,
          playerTransform.y,
          run.time,
        );
        this.ui.updateBoss(
          this.simulation.bossHud,
          playerTransform.x,
          playerTransform.y,
        );
      }
      this.ui.updateTask(this.simulation.taskHud);
    }
  }
}
