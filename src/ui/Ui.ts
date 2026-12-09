import { SUPPORT_EMAIL } from '@/app/config';
import type { ClassId } from '@/core/save/ClassId';
import type { CodexData } from '@/core/save/Codex';
import type { GameMode } from '@/core/save/GameMode';
import type { SaveData } from '@/core/save/SaveStore';
import { normalizeWeekly } from '@/core/save/Weekly';
import type {
  GameSettings,
  GraphicsQuality,
  Language,
} from '@/core/settings';
import { BIOME_LIST, type BiomeId } from '@/game/city/biomes';
import {
  ACHIEVEMENT_TIERS,
  ACHIEVEMENTS,
  achievedTiers,
  rankIndexForTiers,
  totalTiersAvailable,
  totalTiersUnlocked,
  type AchievementDef,
  type AchievementUnlock,
} from '@/game/content/achievements';
import {
  CLASSES,
  CLASS_COST_CHEVRONS,
  CLASS_BY_ID,
  type ClassAbilityHud,
} from '@/game/content/classes';
import { contractForWeek } from '@/game/content/contracts';
import { dailyForDate } from '@/game/content/daily';
import { BOSSES, CHAMPION } from '@/game/content/bosses';
import { ENEMIES } from '@/game/content/enemies';
import { META_UPGRADES, metaCost, metaLevel } from '@/game/content/meta';
import { EVOLUTIONS } from '@/game/content/evolutions';
import { WEAPON_BY_ID, WEAPONS } from '@/game/content/weapons';
import type { UpgradeOffer } from '@/game/content/upgrades';
import type { RunState } from '@/game/RunState';
import type { BossHudState } from '@/game/systems/bosses';
import type { TaskHudState } from '@/game/systems/tasks';
import { TASK_COST_MEDALS } from '@/game/content/tasks';
import { getContentText } from '@/game/content/localization';
import { translate } from '@/ui/i18n';

export interface UiCallbacks {
  onStart(mode: GameMode): void;
  onRestart(): void;
  onResume(): void;
  onChooseUpgrade(id: string): void;
  onAdRevive(): void;
  onAdReviveSkip(): void;
  onAdDoubleGold(): void;
  onAdReroll(): void;
  onAdChevron(): void;
  onSkipTutorial(): void;
  onOpenShop(): void;
  onCloseShop(): void;
  onBuyMeta(id: string): void;
  onToggleAudio(): void;
  onPause(): void;
  onVirtualAxis(x: number, y: number): void;
  onNextLevel(): void;
  onHardcore(): void;
  onLightReplay(): void;
  onOpenSettings(): void;
  onCloseSettings(): void;
  onSettingsChange(settings: GameSettings): void;
  onOpenCodex(): void;
  onCloseCodex(): void;
  onOpenAchievements(): void;
  onCloseAchievements(): void;
  onOpenDaily(): void;
  onCloseDaily(): void;
  onClaimDaily(taskId: string): void;
  onToggleContract(active: boolean): void;
  onSelectTitle(index: number): void;
  onExitToMenu(): void;
  onResetProgress(): void;
  onOpenClasses(): void;
  onCloseClasses(): void;
  onSelectClass(id: ClassId): void;
  onToggleAbility(): void;
}

export interface GameOverSummary {
  time: number;
  kills: number;
  level: number;
  earned: number;
  totalGold: number;
  bestTime: number;
  bestKills: number;
}

export interface VictorySummary {
  stage: number;
  mode: GameMode;
  time: number;
  kills: number;
  level: number;
  bosses: number;
  hardcoreUnlocked: boolean;
}

export interface RunStatsSummary {
  time: number;
  kills: number;
  level: number;
  bosses: number;
  goldEarned: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  timeByBiome: Record<string, number>;
  killsByBiome: Record<string, number>;
  xpByBiome: Record<string, number>;
  killsByType: Record<string, number>;
  weapons: { id: string; level: number }[];
}

type ScreenName =
  | 'menu'
  | 'shop'
  | 'pause'
  | 'levelup'
  | 'revive'
  | 'gameover'
  | 'victory'
  | 'settings'
  | 'codex'
  | 'stats'
  | 'achievements'
  | 'daily'
  | 'classes';

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function element<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`UI element not found: ${selector}`);
  return found;
}

const TOUCH_RADIUS = 54;
const TOUCH_DEADZONE = 0.12;

/**
 * DOM overlay UI. Kept outside the canvas so text stays crisp and menus can
 * use normal focus/click semantics. The HUD is updated from the run snapshot.
 */
export class Ui {
  private readonly hud: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly level: HTMLElement;
  private readonly kills: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly weapons: HTMLElement;
  private readonly cards: HTMLElement;
  private readonly levelUpLevel: HTMLElement;
  private readonly levelUpEyebrowText: HTMLElement;
  private readonly levelUpTitle: HTMLElement;
  private readonly levelUpHint: HTMLElement;
  private readonly screens: Record<ScreenName, HTMLElement>;

  private readonly metaGold: HTMLElement;
  private readonly metaTime: HTMLElement;
  private readonly metaKills: HTMLElement;
  private readonly shopGold: HTMLElement;
  private readonly shopList: HTMLElement;
  private readonly soundToggle: HTMLButtonElement;
  private readonly toast: HTMLElement;

  private readonly bossPanel: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossStatus: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossDistance: HTMLElement;
  private readonly bossTimer: HTMLElement;

  private readonly taskPanel: HTMLElement;
  private readonly taskName: HTMLElement;
  private readonly taskProgress: HTMLElement;
  private readonly taskFill: HTMLElement;
  private readonly taskMedals: HTMLElement;
  private readonly taskCompleted: HTMLElement;
  private readonly supplyHint: HTMLElement;

  private readonly worldPhase: HTMLElement;
  private readonly worldWeather: HTMLElement;
  private readonly worldBiome: HTMLElement;
  private readonly worldMode: HTMLElement;
  private readonly worldModeDot: HTMLElement;
  private readonly worldNoGold: HTMLElement;
  private readonly edgeWarning: HTMLElement;
  private readonly edgeVignette: HTMLElement;
  private readonly edgeDistance: HTMLElement;
  private readonly brandMark: HTMLElement;
  private readonly classButton: HTMLElement;
  private readonly classMenuChevrons: HTMLElement;
  private readonly classGrid: HTMLElement;
  private readonly classChevrons: HTMLElement;
  private readonly abilityName: HTMLElement;
  private readonly abilityStatus: HTMLElement;
  private readonly abilityButton: HTMLButtonElement;
  private readonly modeButtons: HTMLButtonElement[];
  private selectedMode: GameMode = 'normal';
  private hardcoreModeUnlocked = false;

  private readonly pauseMap: HTMLCanvasElement;
  private readonly pauseMapContext: CanvasRenderingContext2D | null;
  private readonly pauseBiome: HTMLElement;
  private readonly pauseLog: HTMLElement;
  private readonly messageLog: {
    text: string;
    kind: 'info' | 'danger' | 'reward';
  }[] = [];

  private readonly settingsRoot: HTMLElement;
  private readonly settingsValues: Record<string, HTMLElement> = {};

  private readonly codexContent: HTMLElement;
  private readonly codexProgress: HTMLElement;
  private readonly codexTabs: HTMLElement;
  private readonly statsContent: HTMLElement;
  private readonly achievementsContent: HTMLElement;
  private readonly achievementsProgress: HTMLElement;
  private readonly achievementsRank: HTMLElement;
  private readonly achievementsTabs: HTMLElement;
  private readonly titleSelect: HTMLSelectElement;
  private dailyRewardTimer: number | undefined;
  private readonly dailyContent: HTMLElement;
  private readonly dailyStreak: HTMLElement;
  private readonly dailyBadge: HTMLElement;
  private readonly dailyHud: HTMLElement;
  private readonly dailyHudCount: HTMLElement;
  private readonly dailyReward: HTMLElement;
  private readonly confirmExit: HTMLElement;
  private readonly confirmReset: HTMLElement;

  private readonly touchZone: HTMLElement;
  private readonly touchStick: HTMLElement;
  private readonly touchKnob: HTMLElement;
  private readonly touchEnabled: boolean;

  private readonly resultTime: HTMLElement;
  private readonly resultKills: HTMLElement;
  private readonly resultLevel: HTMLElement;
  private readonly resultEarned: HTMLElement;
  private readonly resultGold: HTMLElement;
  private readonly adButtons: {
    doubleGold: HTMLButtonElement;
    reroll: HTMLButtonElement;
    chevron: HTMLButtonElement;
  };
  private readonly tutorialRoot: HTMLElement;
  private readonly tutorialText: HTMLElement;
  private canRerollNow = false;
  private readonly resultBest: HTMLElement;
  private readonly victoryStage: HTMLElement;
  private readonly victoryTime: HTMLElement;
  private readonly victoryKills: HTMLElement;
  private readonly victoryBosses: HTMLElement;
  private readonly victorySubtitle: HTMLElement;

  private currentOffers: UpgradeOffer[] = [];
  private language: Language = 'ru';
  private mutedState = false;
  private lastBiome: BiomeId = 'center';
  private currentScreen: ScreenName | null = null;
  private lastSave: SaveData | null = null;
  private lastOffers: UpgradeOffer[] = [];
  private lastLevel = 1;
  private lastVariant: 'levelup' | 'taskReward' = 'levelup';
  private lastSettings: GameSettings | null = null;
  private lastGameOver: GameOverSummary | null = null;
  private lastVictory: VictorySummary | null = null;
  private lastCodex: CodexData | null = null;
  private lastDaily: SaveData | null = null;
  private lastRunStats: RunStatsSummary | null = null;
  private lastAchievements: SaveData | null = null;
  private achievementFilter:
    | 'all'
    | 'zombies'
    | 'bosses'
    | 'weapons'
    | 'biomes'
    | 'weather'
    | 'hardcore'
    | 'light'
    | 'daily'
    | 'progress'
    | 'rare' = 'all';
  private readonly achievementToastQueue: AchievementUnlock[] = [];
  private achievementToastTimer: number | undefined;
  private achievementNewRank: number | undefined;
  private statsReturn: 'gameover' | 'victory' = 'gameover';
  private codexTab:
    | 'general'
    | 'weapons'
    | 'enemies'
    | 'biomes'
    | 'bosses'
    | 'evolutions'
    | 'rare' = 'general';
  private toastTimer: number | undefined;
  private touchPointer: number | null = null;
  private touchOriginX = 0;
  private touchOriginY = 0;
  private touchBaseX = 0;
  private touchBaseY = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: UiCallbacks,
  ) {
    this.touchEnabled =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        (navigator.maxTouchPoints ?? 0) > 0);

    this.root.innerHTML = `
      <button class="sound-toggle" data-audio-toggle type="button" aria-label="Звук" aria-pressed="false">🔊</button>
      <div class="brand-mark is-hidden" data-brand-mark>PROZOMB_ID</div>
      <div class="toast is-hidden" data-toast></div>
      <div class="edge-vignette is-hidden" data-edge-vignette></div>
      <div class="edge-warning is-hidden" data-edge-warning>
        <strong data-i18n="hud.edgeWarning">ЗАРАЖЁННЫЙ ПЕРИМЕТР</strong>
        <span data-edge-distance></span>
      </div>

      <div class="hud is-hidden" data-hud>
        <div class="xp-bar"><div class="xp-bar__fill" data-xp></div></div>
        <div class="hud__top">
          <div class="hud__stat">
            <span class="hud__label" data-i18n="hud.level">Уровень</span>
            <strong data-level>1</strong>
          </div>
          <div class="hud__center">
            <div class="hud__timer" data-timer>00:00</div>
            <div class="hud__world">
              <span data-world-phase>День</span>
              <span class="hud__world-dot">·</span>
              <span data-world-weather>Ясно</span>
              <span class="hud__world-dot">·</span>
              <span data-world-biome>Центр города</span>
              <span class="hud__world-dot is-hidden" data-world-mode-dot>·</span>
              <span class="hud__world-mode is-hidden" data-world-mode></span>
              <span class="hud__no-gold is-hidden" data-world-no-gold data-i18n="hud.noGold">Без монет</span>
            </div>
          </div>
          <div class="hud__stat hud__stat--right">
            <span class="hud__label" data-i18n="hud.kills">Убийства</span>
            <strong data-kills>0</strong>
          </div>
        </div>
        <div class="boss-panel is-timer" data-boss-panel>
          <div class="boss-panel__head">
            <strong data-boss-name data-i18n="hud.nextBoss">Следующий босс</strong>
            <span data-boss-status>через 05:00</span>
          </div>
          <div class="boss-panel__bar"><div class="boss-panel__fill" data-boss-fill></div></div>
          <div class="boss-panel__meta">
            <span data-boss-distance></span>
            <span data-boss-timer></span>
          </div>
        </div>
        <div class="task-panel is-hidden" data-task-panel>
          <div class="task-panel__head">
            <strong data-task-name data-i18n="hud.task">Задание</strong>
            <span data-task-progress>0 / 0</span>
          </div>
          <div class="task-panel__bar"><div class="task-panel__fill" data-task-fill></div></div>
          <div class="task-panel__meta">
            <span data-task-medals>Медали: 0</span>
            <span data-task-completed>Выполнено: 0</span>
          </div>
        </div>
        <div class="supply-hint is-hidden" data-supply-hint></div>
        <div class="hud__bottom">
          <div class="hp-block">
            <div class="hp-bar">
              <div class="hp-bar__fill" data-hp></div>
              <span data-hp-text>100 / 100</span>
            </div>
            <div class="weapons" data-weapons>Пистолет 1</div>
          </div>
        </div>
        <button class="daily-hud is-hidden" data-action="daily-hud" type="button" aria-label="Ежедневные задания" data-i18n-aria="daily.title">
          <span>📋</span><b data-daily-hud-count>0</b>
        </button>
        <button class="ability-hud is-hidden" data-action="class-ability" type="button">
          <span data-ability-name>Способность</span>
          <b data-ability-status>Q</b>
        </button>
        <button class="hud__pause" data-action="pause" type="button" aria-label="Пауза" data-i18n-aria="hud.pause">II</button>
        <div class="hud__hint"><strong class="hud__brand">PROZOMB_ID</strong><span data-i18n="hud.hint">WASD / стрелки — движение · ESC — пауза</span></div>
        <div class="touch-zone is-hidden" data-touch>
          <div class="touch-stick is-hidden" data-stick>
            <div class="touch-stick__knob" data-knob></div>
          </div>
        </div>
      </div>

      <div class="tutorial ds-hud is-hidden" data-tutorial>
        <p data-tutorial-text></p>
        <button class="btn btn--ghost" data-action="tutorial-skip" type="button" data-i18n="tutorial.skip">Пропустить</button>
      </div>

      <section class="screen screen--menu is-hidden" data-screen="menu">
        <div class="panel panel--menu dossier">
          <div class="dossier__strip">
            <span>PZ-0417</span>
            <span data-i18n="menu.fileTag">Карантинное дело</span>
            <span data-i18n="menu.fileStatus">Статус: не установлен</span>
          </div>
          <div class="dossier__body">
            <div class="dossier__photo" aria-hidden="true">
              <span class="dossier__photo-head"></span>
              <span class="dossier__photo-line"></span>
            </div>
            <div class="dossier__main">
              <p class="eyebrow" data-i18n="menu.eyebrow">Карантинное дело</p>
              <h1 class="logo logo--dossier" aria-label="PROZOMB_ID">
                <span class="logo__word">PROZOMB</span><span class="logo__ground"><span class="logo__head"><span class="logo__head-inner"><span class="logo__crack"></span><span class="logo__mouth"></span></span></span><span class="logo__soil"></span><span class="logo__underscore"></span></span><span class="logo__word logo__word--id">ID</span>
              </h1>
              <p class="tagline" data-i18n="menu.tagline">
                Бесконечная орда. Автоатака. Один шанс продержаться до рассвета.
                Собирай опыт, выбирай улучшения и не дай толпе себя окружить.
              </p>
              <div class="meta-grid">
                <div><span data-i18n="menu.gold">Золото</span><strong data-meta-gold>0</strong></div>
                <div><span data-i18n="menu.bestTime">Рекорд времени</span><strong data-meta-time>00:00</strong></div>
                <div><span data-i18n="menu.bestKills">Рекорд убийств</span><strong data-meta-kills>0</strong></div>
              </div>
            </div>
          </div>
          <div class="menu-start">
            <button class="btn btn--primary" data-action="start" type="button" data-i18n="menu.start">Начать вылазку</button>
            <div class="mode-switch" data-mode-switch role="group" aria-label="Режим">
              <button class="mode-switch__item is-active" data-mode="normal" type="button" data-i18n="mode.normal">Обычный</button>
              <button class="mode-switch__item" data-mode="light" type="button" data-i18n="mode.light">Лёгкий</button>
              <button class="mode-switch__item is-hidden" data-mode="hardcore" type="button" data-i18n="mode.hardcore">Хардкор</button>
            </div>
          </div>
          <div class="menu-links">
            <button class="btn btn--ghost menu-class" data-action="classes" type="button">
              <span data-i18n="menu.class">Класс</span>:
              <strong data-class-name>Без класса</strong>
              <span class="menu-class__chevrons">· <b data-class-chevrons>0</b> ★</span>
            </button>
            <button class="btn btn--ghost menu-daily" data-action="daily" type="button">
              <span data-i18n="menu.daily">Ежедневные задания</span>
              <span class="menu-badge is-hidden" data-daily-badge>0</span>
            </button>
            <button class="btn btn--ghost" data-action="shop" type="button" data-i18n="menu.shop">Мастерская</button>
            <button class="btn btn--ghost" data-action="achievements" type="button" data-i18n="menu.achievements">Достижения</button>
            <button class="btn btn--ghost" data-action="codex" type="button" data-i18n="menu.codex">Библия выживальщика</button>
            <button class="btn btn--ghost" data-action="settings" type="button" data-i18n="menu.settings">Настройки</button>
          </div>
          <div class="dossier__footer">
            <p class="hint" data-i18n="menu.hint">WASD / стрелки — движение · ESC — пауза · оружие стреляет само</p>
            <span class="dossier__barcode" aria-hidden="true"></span>
          </div>
        </div>
      </section>

      <section class="screen screen--shop is-hidden" data-screen="shop">
        <div class="panel panel--shop">
          <header class="shop__head">
            <div>
              <p class="eyebrow" data-i18n="shop.eyebrow">Мастерская</p>
              <h2 data-i18n="shop.title">Постоянные улучшения</h2>
              <p class="muted" data-i18n="shop.subtitle">Золото и купленные уровни сохраняются между вылазками.</p>
            </div>
            <div class="shop__gold">
              <span data-i18n="shop.gold">Золото</span>
              <strong data-shop-gold>0</strong>
            </div>
          </header>
          <div class="shop" data-shop-list></div>
          <button class="btn btn--ghost" data-action="close-shop" type="button" data-i18n="shop.back">Назад</button>
        </div>
      </section>

      <section class="screen screen--pause is-hidden" data-screen="pause">
        <div class="panel panel--small">
          <p class="eyebrow" data-i18n="pause.eyebrow">Пауза</p>
          <h2 data-i18n="pause.title">Передышка</h2>
          <p class="muted" data-i18n="pause.text">Орда подождёт. Но недолго.</p>
          <div class="pause-map">
            <canvas data-biome-map width="320" height="220" aria-label="Карта биомов" data-i18n-aria="pause.mapAria"></canvas>
            <p class="pause-map__current" data-pause-biome>Текущий биом: Центр города</p>
          </div>
          <section class="pause-log">
            <h3 data-i18n="pause.logTitle">Последние события</h3>
            <ul class="pause-log__list" data-pause-log></ul>
          </section>
          <button class="btn btn--primary" data-action="resume" type="button" data-i18n="pause.resume">Продолжить</button>
          <button class="btn btn--ghost" data-action="settings" type="button" data-i18n="pause.settings">Настройки</button>
          <button class="btn btn--ghost" data-action="exit-menu" type="button" data-i18n="pause.exit">В главное меню</button>
          <p class="hint" data-i18n="pause.hint">ESC — вернуться в бой</p>
        </div>
      </section>

      <section class="screen screen--levelup is-hidden" data-screen="levelup">
        <div class="levelup">
          <header class="levelup__head">
            <p class="eyebrow"><span data-levelup-eyebrow-text>Уровень</span> <span data-levelup-level>2</span></p>
            <h2 data-levelup-title>Выбери улучшение</h2>
          </header>
          <div class="cards" data-cards></div>
          <button class="btn btn--ghost is-hidden" data-action="ad-reroll" type="button" data-i18n="ad.reroll">Смотреть рекламу → другие карточки</button>
          <p class="hint" data-levelup-hint>Нажми 1, 2 или 3</p>
        </div>
      </section>

      <section class="screen screen--revive is-hidden" data-screen="revive">
        <div class="panel panel--revive ds-hud">
          <p class="eyebrow eyebrow--danger" data-i18n="revive.eyebrow">Второй шанс</p>
          <h2 data-i18n="revive.title">Ещё не конец</h2>
          <p class="muted" data-i18n="revive.text">Один раз за забег можно вернуться в бой с половиной здоровья.</p>
          <button class="btn btn--primary" data-action="ad-revive" type="button" data-i18n="revive.watch">Смотреть рекламу → вернуться в бой</button>
          <button class="btn btn--ghost" data-action="ad-revive-skip" type="button" data-i18n="revive.finish">Завершить забег</button>
        </div>
      </section>

      <section class="screen screen--gameover is-hidden" data-screen="gameover">
        <div class="panel panel--gameover">
          <p class="eyebrow eyebrow--danger" data-i18n="gameover.eyebrow">Вылазка окончена</p>
          <h2 data-i18n="gameover.title">Тебя сожрали</h2>
          <div class="meta-grid meta-grid--four">
            <div><span data-i18n="gameover.time">Время</span><strong data-result-time>00:00</strong></div>
            <div><span data-i18n="gameover.kills">Убийства</span><strong data-result-kills>0</strong></div>
            <div><span data-i18n="gameover.level">Уровень</span><strong data-result-level>1</strong></div>
            <div><span data-i18n="gameover.earned">Заработано</span><strong data-result-earned>0</strong></div>
          </div>
          <p class="muted">
            <span data-i18n="gameover.totalGold">Всего золота:</span>
            <strong data-result-gold>0</strong> ·
            <span data-i18n="gameover.best">Рекорд:</span>
            <span data-result-best>00:00</span>
          </p>
          <button class="btn btn--ghost is-hidden" data-action="ad-double-gold" type="button" data-i18n="ad.doubleGold">Смотреть рекламу → ×2 золото</button>
          <button class="btn btn--primary" data-action="restart" type="button" data-i18n="gameover.restart">Ещё раз</button>
          <button class="btn btn--ghost" data-action="stats" type="button" data-i18n="stats.open">Статистика забега</button>
          <button class="btn btn--ghost" data-action="menu" type="button" data-i18n="gameover.menu">В меню</button>
        </div>
      </section>

      <section class="screen screen--victory is-hidden" data-screen="victory">
        <div class="panel panel--victory">
          <p class="eyebrow" data-i18n="victory.eyebrow">Уровень пройден</p>
          <h2 data-i18n="victory.title">Чемпион повержен</h2>
          <p class="muted" data-victory-subtitle>Город зачищен. Следующий уровень открыт.</p>
          <div class="meta-grid meta-grid--four">
            <div><span data-i18n="victory.stage">Этап</span><strong data-victory-stage>1</strong></div>
            <div><span data-i18n="victory.time">Время</span><strong data-victory-time>00:00</strong></div>
            <div><span data-i18n="victory.kills">Убийства</span><strong data-victory-kills>0</strong></div>
            <div><span data-i18n="victory.bosses">Боссы</span><strong data-victory-bosses>6</strong></div>
          </div>
          <button class="btn btn--primary" data-action="next-level" type="button" data-i18n="victory.next">Следующий уровень</button>
          <button class="btn btn--ghost" data-action="stats" type="button" data-i18n="stats.open">Статистика забега</button>
          <button class="btn btn--ghost" data-action="hardcore" type="button" data-i18n="victory.hardcore">Хардкор: пройти снова</button>
          <button class="btn btn--ghost" data-action="light" type="button" data-i18n="victory.light">Лёгкий режим: пройти снова</button>
          <button class="btn btn--ghost" data-action="menu" type="button" data-i18n="victory.menu">В меню</button>
        </div>
      </section>

      <section class="screen screen--stats is-hidden" data-screen="stats">
        <div class="panel panel--stats">
          <p class="eyebrow" data-i18n="stats.eyebrow">Итоги</p>
          <h2 data-i18n="stats.title">Статистика забега</h2>
          <div class="stats" data-stats-content></div>
          <button class="btn btn--primary" data-action="close-stats" type="button" data-i18n="stats.back">Назад</button>
        </div>
      </section>

      <section class="screen screen--codex is-hidden" data-screen="codex">
        <div class="panel panel--codex">
          <header class="codex__head">
            <div>
              <p class="eyebrow" data-i18n="codex.eyebrow">Архив</p>
              <h2 data-i18n="codex.title">Библия выживальщика</h2>
              <p class="muted" data-i18n="codex.subtitle">Знания открываются по мере выживания.</p>
            </div>
            <div class="codex__progress" data-codex-progress></div>
          </header>
          <nav class="codex__tabs" data-codex-tabs>
            <button class="codex__tab is-active" data-codex-tab="general" type="button" data-i18n="codex.tab.general">Общее</button>
            <button class="codex__tab" data-codex-tab="weapons" type="button" data-i18n="codex.tab.weapons">Оружие</button>
            <button class="codex__tab" data-codex-tab="enemies" type="button" data-i18n="codex.tab.enemies">Зомби</button>
            <button class="codex__tab" data-codex-tab="biomes" type="button" data-i18n="codex.tab.biomes">Биомы</button>
            <button class="codex__tab" data-codex-tab="bosses" type="button" data-i18n="codex.tab.bosses">Боссы</button>
            <button class="codex__tab" data-codex-tab="evolutions" type="button" data-i18n="codex.tab.evolutions">Эволюции</button>
            <button class="codex__tab" data-codex-tab="rare" type="button" data-i18n="codex.tab.rare">Редкое</button>
          </nav>
          <div class="codex__content" data-codex-content></div>
          <button class="btn btn--ghost" data-action="close-codex" type="button" data-i18n="codex.close">Назад</button>
        </div>
      </section>

      <section class="screen screen--achievements is-hidden" data-screen="achievements">
        <div class="panel panel--achievements">
          <header class="achievements__head">
            <div>
              <p class="eyebrow" data-i18n="achievement.eyebrow">Коллекция</p>
              <h2 data-i18n="achievement.title">Достижения</h2>
              <p class="muted" data-i18n="achievement.subtitle">Прогресс сохраняется навсегда.</p>
            </div>
            <div class="achievements__summary">
              <strong data-achievements-rank></strong>
              <span data-achievements-progress></span>
              <select data-title-select aria-label="Титул"></select>
            </div>
          </header>
          <nav class="achievements__tabs" data-achievements-tabs>
            <button class="codex__tab is-active" data-achievement-filter="all" type="button" data-i18n="achievement.filter.all">Все</button>
            <button class="codex__tab" data-achievement-filter="zombies" type="button" data-i18n="achievement.filter.zombies">Зомби</button>
            <button class="codex__tab" data-achievement-filter="bosses" type="button" data-i18n="achievement.filter.bosses">Боссы</button>
            <button class="codex__tab" data-achievement-filter="weapons" type="button" data-i18n="achievement.filter.weapons">Оружие</button>
            <button class="codex__tab" data-achievement-filter="biomes" type="button" data-i18n="achievement.filter.biomes">Биомы</button>
            <button class="codex__tab" data-achievement-filter="weather" type="button" data-i18n="achievement.filter.weather">Погода</button>
            <button class="codex__tab" data-achievement-filter="hardcore" type="button" data-i18n="achievement.filter.hardcore">Хардкор</button>
            <button class="codex__tab" data-achievement-filter="light" type="button" data-i18n="achievement.filter.light">Лёгкий</button>
            <button class="codex__tab" data-achievement-filter="daily" type="button" data-i18n="achievement.filter.daily">Серия</button>
            <button class="codex__tab" data-achievement-filter="progress" type="button" data-i18n="achievement.filter.progress">Прогресс</button>
            <button class="codex__tab" data-achievement-filter="rare" type="button" data-i18n="achievement.filter.rare">Редкое</button>
          </nav>
          <div class="achievements__content" data-achievements-content></div>
          <button class="btn btn--ghost" data-action="close-achievements" type="button" data-i18n="achievement.close">Назад</button>
        </div>
      </section>

      <section class="screen screen--daily is-hidden" data-screen="daily">
        <div class="panel panel--daily">
          <header class="achievements__head">
            <div>
              <p class="eyebrow" data-i18n="daily.eyebrow">Ежедневные</p>
              <h2 data-i18n="daily.title">Ежедневные задания</h2>
              <p class="muted" data-i18n="daily.subtitle">Прогресс записывается по итогам забега. Награду нужно забрать вручную.</p>
              <p class="muted daily-note" data-i18n="daily.lightNote">В лёгком режиме ежедневные задания дают только медали.</p>
            </div>
            <div class="achievements__summary">
              <strong data-daily-streak></strong>
            </div>
          </header>
          <div class="daily__content" data-daily-content></div>
          <div class="daily-reward-pop is-hidden" data-daily-reward></div>
          <button class="btn btn--ghost" data-action="close-daily" type="button" data-i18n="daily.close">Назад</button>
        </div>
      </section>

      <div class="confirm is-hidden" data-confirm-exit role="dialog" aria-modal="true">
        <div class="confirm__box">
          <p class="eyebrow eyebrow--danger" data-i18n="pause.confirmEyebrow">Выход</p>
          <h3 data-i18n="pause.confirmTitle">Уверены?</h3>
          <p class="muted" data-i18n="pause.confirmText">Текущий забег будет потерян.</p>
          <button class="btn btn--primary" data-action="confirm-exit" type="button" data-i18n="pause.confirmExit">В главное меню</button>
          <button class="btn btn--ghost" data-action="cancel-exit" type="button" data-i18n="pause.cancel">Отмена</button>
        </div>
      </div>

      <div class="confirm is-hidden" data-confirm-reset role="dialog" aria-modal="true">
        <div class="confirm__box">
          <p class="eyebrow eyebrow--danger" data-i18n="settings.resetEyebrow">Сброс</p>
          <h3 data-i18n="settings.resetTitle">Сбросить всё?</h3>
          <p class="muted" data-i18n="settings.resetText">Будут удалены монеты, улучшения, достижения, кодекс и ежедневный прогресс. Настройки останутся.</p>
          <button class="btn btn--danger" data-action="confirm-reset" type="button" data-i18n="settings.resetConfirm">Сбросить</button>
          <button class="btn btn--ghost" data-action="cancel-reset" type="button" data-i18n="settings.cancel">Отмена</button>
        </div>
      </div>

      <section class="screen screen--classes is-hidden" data-screen="classes">
        <div class="panel panel--classes">
          <header class="achievements__head">
            <div>
              <p class="eyebrow" data-i18n="classes.eyebrow">Персонаж</p>
              <h2 data-i18n="classes.title">Класс</h2>
              <p class="muted" data-i18n="classes.subtitle">Класс даёт активную способность. Запуск забега с классом стоит 3 шеврона.</p>
            </div>
            <div class="achievements__summary">
              <strong><span data-classes-chevrons>0</span> / 6 ★</strong>
            </div>
          </header>
          <div class="classes__grid" data-class-grid></div>
          <button class="btn btn--ghost is-hidden" data-action="ad-chevron" type="button" data-i18n="ad.chevron">Смотреть рекламу → +1 шеврон</button>
          <button class="btn btn--ghost" data-action="close-classes" type="button" data-i18n="classes.close">Назад</button>
        </div>
      </section>

      <section class="screen screen--settings is-hidden" data-screen="settings">
        <div class="panel panel--settings">
          <p class="eyebrow" data-i18n="settings.eyebrow">Настройки</p>
          <h2 data-i18n="settings.title">Настройки игры</h2>
          <p class="muted" data-i18n="settings.subtitle">Звук, эффекты и язык интерфейса сохраняются автоматически.</p>
          <div class="settings" data-settings>
            <label class="settings-row">
              <span data-i18n="settings.music">Музыка</span>
              <input type="range" data-setting="music" min="0" max="100" step="5">
              <b data-setting-value="music">70</b>
            </label>
            <label class="settings-row">
              <span data-i18n="settings.sfx">Звуки</span>
              <input type="range" data-setting="sfx" min="0" max="100" step="5">
              <b data-setting-value="sfx">80</b>
            </label>
            <label class="settings-row settings-row--toggle">
              <span data-i18n="settings.shake">Тряска экрана</span>
              <input type="checkbox" data-setting="screenShake">
            </label>
            <label class="settings-row settings-row--toggle">
              <span data-i18n="settings.damageNumbers">Цифры урона</span>
              <input type="checkbox" data-setting="damageNumbers">
            </label>
            <label class="settings-row settings-row--toggle">
              <span data-i18n="settings.flashReduction">Меньше вспышек</span>
              <input type="checkbox" data-setting="flashReduction">
            </label>
            <label class="settings-row">
              <span data-i18n="settings.particles">Плотность частиц</span>
              <input type="range" data-setting="particles" min="0" max="100" step="10">
              <b data-setting-value="particles">100</b>
            </label>
            <label class="settings-row">
              <span data-i18n="settings.uiScale">Масштаб интерфейса</span>
              <input type="range" data-setting="uiScale" min="85" max="120" step="5">
              <b data-setting-value="uiScale">100</b>
            </label>
            <label class="settings-row settings-row--toggle">
              <span data-i18n="settings.colorblind">Цветокоррекция</span>
              <input type="checkbox" data-setting="colorblind">
            </label>
            <label class="settings-row">
              <span data-i18n="settings.quality">Качество графики</span>
              <select data-setting="quality">
                <option value="low" data-i18n="quality.low">Низкое</option>
                <option value="medium" data-i18n="quality.medium">Среднее</option>
                <option value="high" data-i18n="quality.high">Высокое</option>
              </select>
            </label>
            <label class="settings-row">
              <span data-i18n="settings.language">Язык</span>
              <select data-setting="language">
                <option value="ru">Русский</option>
                <option value="en">English</option>
                <option value="tr">Türkçe</option>
              </select>
            </label>
          </div>
          <div class="settings-reset">
            <p class="muted" data-i18n="settings.resetHint">Полный сброс удалит монеты, улучшения, достижения, кодекс и ежедневный прогресс.</p>
            <button class="btn btn--danger" data-action="reset-progress" type="button" data-i18n="settings.reset">Сбросить весь прогресс</button>
          </div>
          <div class="settings-support ds-hud">
            <p class="eyebrow" data-i18n="support.title">Поддержка</p>
            <p class="muted" data-i18n="support.note">Нашли баг или есть вопрос — напишите нам.</p>
            <div class="settings-support__row">
              <code data-support-email>support@example.com</code>
              <button class="btn btn--ghost" data-action="copy-support" type="button" data-i18n="support.copy">Скопировать</button>
              <a class="btn btn--ghost" data-support-mail href="mailto:support@example.com" data-i18n="support.write">Написать</a>
            </div>
          </div>
          <button class="btn btn--primary" data-action="close-settings" type="button" data-i18n="settings.close">Готово</button>
        </div>
      </section>
    `;

    this.hud = element(this.root, '[data-hud]');
    this.timer = element(this.root, '[data-timer]');
    this.level = element(this.root, '[data-level]');
    this.kills = element(this.root, '[data-kills]');
    this.xpFill = element(this.root, '[data-xp]');
    this.hpFill = element(this.root, '[data-hp]');
    this.hpText = element(this.root, '[data-hp-text]');
    this.weapons = element(this.root, '[data-weapons]');
    this.cards = element(this.root, '[data-cards]');
    this.levelUpLevel = element(this.root, '[data-levelup-level]');
    this.levelUpEyebrowText = element(this.root, '[data-levelup-eyebrow-text]');
    this.levelUpTitle = element(this.root, '[data-levelup-title]');
    this.levelUpHint = element(this.root, '[data-levelup-hint]');
    this.soundToggle = element(this.root, '[data-audio-toggle]');
    this.toast = element(this.root, '[data-toast]');
    this.bossPanel = element(this.root, '[data-boss-panel]');
    this.bossName = element(this.root, '[data-boss-name]');
    this.bossStatus = element(this.root, '[data-boss-status]');
    this.bossFill = element(this.root, '[data-boss-fill]');
    this.bossDistance = element(this.root, '[data-boss-distance]');
    this.bossTimer = element(this.root, '[data-boss-timer]');
    this.taskPanel = element(this.root, '[data-task-panel]');
    this.taskName = element(this.root, '[data-task-name]');
    this.taskProgress = element(this.root, '[data-task-progress]');
    this.taskFill = element(this.root, '[data-task-fill]');
    this.taskMedals = element(this.root, '[data-task-medals]');
    this.taskCompleted = element(this.root, '[data-task-completed]');
    this.supplyHint = element(this.root, '[data-supply-hint]');
    this.worldPhase = element(this.root, '[data-world-phase]');
    this.worldWeather = element(this.root, '[data-world-weather]');
    this.worldBiome = element(this.root, '[data-world-biome]');
    this.worldMode = element(this.root, '[data-world-mode]');
    this.worldModeDot = element(this.root, '[data-world-mode-dot]');
    this.worldNoGold = element(this.root, '[data-world-no-gold]');
    this.edgeWarning = element(this.root, '[data-edge-warning]');
    this.edgeVignette = element(this.root, '[data-edge-vignette]');
    this.edgeDistance = element(this.root, '[data-edge-distance]');
    this.brandMark = element(this.root, '[data-brand-mark]');
    this.modeButtons = [
      ...this.root.querySelectorAll<HTMLButtonElement>('[data-mode]'),
    ];
    this.pauseMap = element<HTMLCanvasElement>(this.root, '[data-biome-map]');
    this.pauseMapContext = this.pauseMap.getContext('2d');
    this.pauseBiome = element(this.root, '[data-pause-biome]');
    this.pauseLog = element(this.root, '[data-pause-log]');
    this.settingsRoot = element(this.root, '[data-settings]');
    this.settingsValues.music = element(this.root, '[data-setting-value="music"]');
    this.settingsValues.sfx = element(this.root, '[data-setting-value="sfx"]');
    this.settingsValues.particles = element(
      this.root,
      '[data-setting-value="particles"]',
    );
    this.settingsValues.uiScale = element(
      this.root,
      '[data-setting-value="uiScale"]',
    );
    this.codexContent = element(this.root, '[data-codex-content]');
    this.codexProgress = element(this.root, '[data-codex-progress]');
    this.codexTabs = element(this.root, '[data-codex-tabs]');
    this.statsContent = element(this.root, '[data-stats-content]');
    this.achievementsContent = element(
      this.root,
      '[data-achievements-content]',
    );
    this.achievementsProgress = element(
      this.root,
      '[data-achievements-progress]',
    );
    this.achievementsRank = element(this.root, '[data-achievements-rank]');
    this.achievementsTabs = element(this.root, '[data-achievements-tabs]');
    this.titleSelect = element<HTMLSelectElement>(
      this.root,
      '[data-title-select]',
    );
    this.dailyContent = element(this.root, '[data-daily-content]');
    this.dailyStreak = element(this.root, '[data-daily-streak]');
    this.dailyBadge = element(this.root, '[data-daily-badge]');
    this.dailyHud = element(this.root, '[data-action="daily-hud"]');
    this.dailyHudCount = element(this.root, '[data-daily-hud-count]');
    this.dailyReward = element(this.root, '[data-daily-reward]');
    this.confirmExit = element(this.root, '[data-confirm-exit]');
    this.confirmReset = element(this.root, '[data-confirm-reset]');
    this.classButton = element(this.root, '[data-class-name]');
    this.classMenuChevrons = element(this.root, '[data-class-chevrons]');
    this.classGrid = element(this.root, '[data-class-grid]');
    this.classChevrons = element(this.root, '[data-classes-chevrons]');
    this.abilityName = element(this.root, '[data-ability-name]');
    this.abilityStatus = element(this.root, '[data-ability-status]');
    this.abilityButton = element<HTMLButtonElement>(
      this.root,
      '[data-action="class-ability"]',
    );
    this.touchZone = element(this.root, '[data-touch]');
    this.touchStick = element(this.root, '[data-stick]');
    this.touchKnob = element(this.root, '[data-knob]');

    this.screens = {
      menu: element(this.root, '[data-screen="menu"]'),
      shop: element(this.root, '[data-screen="shop"]'),
      pause: element(this.root, '[data-screen="pause"]'),
      levelup: element(this.root, '[data-screen="levelup"]'),
      revive: element(this.root, '[data-screen="revive"]'),
      gameover: element(this.root, '[data-screen="gameover"]'),
      victory: element(this.root, '[data-screen="victory"]'),
      settings: element(this.root, '[data-screen="settings"]'),
      codex: element(this.root, '[data-screen="codex"]'),
      stats: element(this.root, '[data-screen="stats"]'),
      achievements: element(this.root, '[data-screen="achievements"]'),
      daily: element(this.root, '[data-screen="daily"]'),
      classes: element(this.root, '[data-screen="classes"]'),
    };

    this.metaGold = element(this.root, '[data-meta-gold]');
    this.metaTime = element(this.root, '[data-meta-time]');
    this.metaKills = element(this.root, '[data-meta-kills]');
    this.shopGold = element(this.root, '[data-shop-gold]');
    this.shopList = element(this.root, '[data-shop-list]');
    this.resultTime = element(this.root, '[data-result-time]');
    this.resultKills = element(this.root, '[data-result-kills]');
    this.resultLevel = element(this.root, '[data-result-level]');
    this.resultEarned = element(this.root, '[data-result-earned]');
    this.resultGold = element(this.root, '[data-result-gold]');
    this.adButtons = {
      doubleGold: element<HTMLButtonElement>(this.root, '[data-action="ad-double-gold"]'),
      reroll: element<HTMLButtonElement>(this.root, '[data-action="ad-reroll"]'),
      chevron: element<HTMLButtonElement>(this.root, '[data-action="ad-chevron"]'),
    };
    this.tutorialRoot = element(this.root, '[data-tutorial]');
    this.tutorialText = element(this.root, '[data-tutorial-text]');
    this.resultBest = element(this.root, '[data-result-best]');
    this.victoryStage = element(this.root, '[data-victory-stage]');
    this.victoryTime = element(this.root, '[data-victory-time]');
    this.victoryKills = element(this.root, '[data-victory-kills]');
    this.victoryBosses = element(this.root, '[data-victory-bosses]');
    this.victorySubtitle = element(this.root, '[data-victory-subtitle]');

    element<HTMLElement>(this.root, '[data-action="start"]').addEventListener('click', () => {
      this.callbacks.onStart(this.selectedMode);
    });
    for (const button of this.modeButtons) {
      button.addEventListener('click', () => {
        this.setSelectedMode(button.dataset.mode as GameMode);
      });
    }
    element<HTMLElement>(this.root, '[data-action="restart"]').addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    element<HTMLElement>(this.root, '[data-action="ad-revive"]').addEventListener(
      'click',
      () => {
        this.callbacks.onAdRevive();
      },
    );
    element<HTMLElement>(this.root, '[data-action="ad-revive-skip"]').addEventListener(
      'click',
      () => {
        this.callbacks.onAdReviveSkip();
      },
    );
    element<HTMLElement>(this.root, '[data-action="ad-double-gold"]').addEventListener(
      'click',
      () => {
        this.callbacks.onAdDoubleGold();
      },
    );
    element<HTMLElement>(this.root, '[data-action="ad-reroll"]').addEventListener(
      'click',
      () => {
        this.callbacks.onAdReroll();
      },
    );
    element<HTMLElement>(this.root, '[data-action="ad-chevron"]').addEventListener(
      'click',
      () => {
        this.callbacks.onAdChevron();
      },
    );
    element<HTMLElement>(this.root, '[data-action="tutorial-skip"]').addEventListener(
      'click',
      () => {
        this.callbacks.onSkipTutorial();
      },
    );
    element<HTMLElement>(this.root, '[data-action="copy-support"]').addEventListener(
      'click',
      () => {
        void this.copySupportEmail();
      },
    );
    const supportEmail = element(this.root, '[data-support-email]');
    supportEmail.textContent = SUPPORT_EMAIL;
    const supportMail = element<HTMLAnchorElement>(this.root, '[data-support-mail]');
    supportMail.href = `mailto:${SUPPORT_EMAIL}`;
    element<HTMLElement>(this.root, '[data-action="resume"]').addEventListener('click', () => {
      this.callbacks.onResume();
    });
    element<HTMLElement>(this.root, '[data-action="shop"]').addEventListener('click', () => {
      this.callbacks.onOpenShop();
    });
    element<HTMLElement>(this.root, '[data-action="codex"]').addEventListener('click', () => {
      this.callbacks.onOpenCodex();
    });
    element<HTMLElement>(this.root, '[data-action="close-codex"]').addEventListener('click', () => {
      this.callbacks.onCloseCodex();
    });
    element<HTMLElement>(this.root, '[data-action="achievements"]').addEventListener('click', () => {
      this.callbacks.onOpenAchievements();
    });
    element<HTMLElement>(this.root, '[data-action="close-achievements"]').addEventListener('click', () => {
      this.callbacks.onCloseAchievements();
    });
    element<HTMLElement>(this.root, '[data-action="classes"]').addEventListener('click', () => {
      this.callbacks.onOpenClasses();
    });
    element<HTMLElement>(this.root, '[data-action="close-classes"]').addEventListener('click', () => {
      this.callbacks.onCloseClasses();
    });
    this.classGrid.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const button = target.closest<HTMLButtonElement>('[data-class-pick]');
      if (!button) return;
      this.callbacks.onSelectClass(
        (button.dataset.classPick ?? 'none') as ClassId,
      );
    });
    this.abilityButton.addEventListener('click', () => {
      this.callbacks.onToggleAbility();
    });
    element<HTMLElement>(this.root, '[data-action="daily"]').addEventListener('click', () => {
      this.callbacks.onOpenDaily();
    });
    this.dailyHud.addEventListener('click', () => {
      this.callbacks.onOpenDaily();
    });
    element<HTMLElement>(this.root, '[data-action="close-daily"]').addEventListener('click', () => {
      this.callbacks.onCloseDaily();
    });
    this.dailyContent.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const contract = target.closest<HTMLButtonElement>(
        '[data-contract-action]',
      );
      if (contract) {
        this.callbacks.onToggleContract(
          contract.dataset.contractAction === 'on',
        );
        return;
      }
      const button = target.closest<HTMLButtonElement>('[data-claim-daily]');
      if (!button) return;
      this.callbacks.onClaimDaily(button.dataset.claimDaily ?? '');
    });
    this.titleSelect.addEventListener('change', () => {
      this.callbacks.onSelectTitle(Number(this.titleSelect.value));
    });
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(
      '[data-achievement-filter]',
    )) {
      button.addEventListener('click', () => {
        this.achievementFilter = (button.dataset.achievementFilter ??
          'all') as typeof this.achievementFilter;
        if (this.lastAchievements) {
          this.renderAchievements(this.lastAchievements);
        }
      });
    }
    for (const button of this.root.querySelectorAll<HTMLElement>(
      '[data-action="stats"]',
    )) {
      button.addEventListener('click', () => {
        if (this.lastRunStats) this.showRunStats(this.lastRunStats);
      });
    }
    element<HTMLElement>(this.root, '[data-action="close-stats"]').addEventListener('click', () => {
      this.closeRunStats();
    });
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(
      '[data-codex-tab]',
    )) {
      button.addEventListener('click', () => {
        this.codexTab = (button.dataset.codexTab ??
          'general') as typeof this.codexTab;
        this.renderCodex();
      });
    }
    element<HTMLElement>(this.root, '[data-action="close-shop"]').addEventListener('click', () => {
      this.callbacks.onCloseShop();
    });
    for (const button of this.root.querySelectorAll<HTMLElement>(
      '[data-action="settings"]',
    )) {
      button.addEventListener('click', () => this.callbacks.onOpenSettings());
    }
    element<HTMLElement>(this.root, '[data-action="close-settings"]').addEventListener('click', () => {
      this.callbacks.onCloseSettings();
    });
    element<HTMLElement>(this.root, '[data-action="exit-menu"]').addEventListener('click', () => {
      this.confirmExit.classList.remove('is-hidden');
    });
    element<HTMLElement>(this.root, '[data-action="cancel-exit"]').addEventListener('click', () => {
      this.confirmExit.classList.add('is-hidden');
    });
    element<HTMLElement>(this.root, '[data-action="confirm-exit"]').addEventListener('click', () => {
      this.confirmExit.classList.add('is-hidden');
      this.callbacks.onExitToMenu();
    });
    element<HTMLElement>(this.root, '[data-action="reset-progress"]').addEventListener('click', () => {
      this.confirmReset.classList.remove('is-hidden');
    });
    element<HTMLElement>(this.root, '[data-action="cancel-reset"]').addEventListener('click', () => {
      this.confirmReset.classList.add('is-hidden');
    });
    element<HTMLElement>(this.root, '[data-action="confirm-reset"]').addEventListener('click', () => {
      this.confirmReset.classList.add('is-hidden');
      this.callbacks.onResetProgress();
    });
    element<HTMLElement>(this.root, '[data-action="menu"]').addEventListener('click', () => {
      this.callbacks.onCloseShop();
    });
    element<HTMLElement>(this.root, '[data-action="next-level"]').addEventListener('click', () => {
      this.callbacks.onNextLevel();
    });
    element<HTMLElement>(this.root, '[data-action="hardcore"]').addEventListener('click', () => {
      this.callbacks.onHardcore();
    });
    element<HTMLElement>(this.root, '[data-action="light"]').addEventListener('click', () => {
      this.callbacks.onLightReplay();
    });
    element<HTMLElement>(this.root, '[data-action="pause"]').addEventListener('click', () => {
      this.callbacks.onPause();
    });
    this.soundToggle.addEventListener('click', () => {
      this.callbacks.onToggleAudio();
    });

    this.shopList.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const button = target.closest<HTMLButtonElement>('[data-buy]');
      if (!button) return;
      this.callbacks.onBuyMeta(button.dataset.buy ?? '');
    });

    this.settingsRoot.addEventListener('input', () => this.emitSettings());
    this.settingsRoot.addEventListener('change', () => this.emitSettings());

    this.touchZone.addEventListener('pointerdown', this.onTouchDown);
    this.touchZone.addEventListener('pointermove', this.onTouchMove);
    this.touchZone.addEventListener('pointerup', this.onTouchUp);
    this.touchZone.addEventListener('pointercancel', this.onTouchUp);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('blur', this.onWindowBlur);
    this.translateStatic();
  }

  translate(key: string, variables?: Record<string, string | number>): string {
    return translate(this.language, key, variables);
  }

  setLanguage(language: Language): void {
    this.language = language;
    document.documentElement.lang = language;
    this.translateStatic();
    this.setMuted(this.mutedState);
    this.refreshCurrentScreen();
  }

  private t(key: string, variables?: Record<string, string | number>): string {
    return translate(this.language, key, variables);
  }

  /** Localized display name for a content definition. */
  contentName(id: string, fallback: string): string {
    return getContentText(this.language, id, fallback).name;
  }

  private contentText(
    id: string,
    fallbackName: string,
    fallbackDescription = '',
  ): { name: string; title: string; description: string } {
    return getContentText(
      this.language,
      id,
      fallbackName,
      fallbackDescription,
    );
  }

  private translateStatic(): void {
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      const key = node.dataset.i18n;
      if (key) node.textContent = this.t(key);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
      const key = node.dataset.i18nAria;
      if (key) node.setAttribute('aria-label', this.t(key));
    }
  }

  private refreshCurrentScreen(): void {
    switch (this.currentScreen) {
      case 'menu':
        if (this.lastSave) this.showMenu(this.lastSave);
        break;
      case 'shop':
        if (this.lastSave) this.showShop(this.lastSave);
        break;
      case 'settings':
        if (this.lastSettings) this.showSettings(this.lastSettings);
        break;
      case 'codex':
        if (this.lastCodex) this.showCodex(this.lastCodex, this.codexTab);
        break;
      case 'stats':
        if (this.lastRunStats) this.showRunStats(this.lastRunStats);
        break;
      case 'achievements':
        if (this.lastAchievements) {
          this.showAchievements(this.lastAchievements, this.achievementFilter);
        }
        break;
      case 'daily':
        if (this.lastDaily) this.showDaily(this.lastDaily);
        break;
      case 'levelup':
        this.showLevelUp(
          this.lastOffers,
          this.lastLevel,
          this.lastVariant,
          this.canRerollNow,
        );
        break;
      case 'revive':
        this.showReviveOffer();
        break;
      case 'gameover':
        if (this.lastGameOver) this.showGameOver(this.lastGameOver);
        break;
      case 'victory':
        if (this.lastVictory) this.showVictory(this.lastVictory);
        break;
      case 'pause':
        this.showPause(this.lastBiome);
        break;
      default:
        break;
    }
  }

  private setSelectedMode(mode: GameMode): void {
    if (mode === 'hardcore' && !this.hardcoreModeUnlocked) return;
    this.selectedMode = mode;
    for (const button of this.modeButtons) {
      button.classList.toggle('is-active', button.dataset.mode === mode);
    }
  }

  showMenu(meta: SaveData): void {
    this.lastSave = meta;
    this.hardcoreModeUnlocked = meta.hardcoreUnlocked;
    const hardcoreButton = this.modeButtons.find(
      (button) => button.dataset.mode === 'hardcore',
    );
    hardcoreButton?.classList.toggle('is-hidden', !meta.hardcoreUnlocked);
    if (!meta.hardcoreUnlocked && this.selectedMode === 'hardcore') {
      this.selectedMode = 'normal';
    }
    this.setSelectedMode(this.selectedMode);
    const classDef =
      meta.classId === 'none' ? null : CLASS_BY_ID.get(meta.classId);
    this.classButton.textContent = classDef
      ? this.contentName(`class:${classDef.id}`, classDef.name)
      : this.t('classes.none');
    this.classMenuChevrons.textContent = String(meta.chevrons);
    this.metaGold.textContent = String(meta.gold);
    this.metaTime.textContent = formatTime(meta.bestTime);
    this.metaKills.textContent = String(meta.bestKills);
    this.showOnly('menu');
  }

  showClasses(save: SaveData, canChevron = false): void {
    this.lastSave = save;
    this.classChevrons.textContent = String(save.chevrons);
    const cards = [
      `<button class="class-card ${save.classId === 'none' ? 'is-active' : ''}" data-class-pick="none" type="button">
        <strong>${this.t('classes.none')}</strong>
        <span>${this.t('classes.noneHint')}</span>
        <b>${this.t('classes.free')}</b>
      </button>`,
      ...CLASSES.map((def) => {
        const disabled = save.chevrons < CLASS_COST_CHEVRONS;
        return `<button class="class-card ${save.classId === def.id ? 'is-active' : ''}" data-class-pick="${def.id}" type="button" ${disabled && save.classId !== def.id ? 'disabled' : ''}>
          <strong>${this.contentName(`class:${def.id}`, def.name)}</strong>
          <span>${this.contentText(`class:${def.id}`, def.name, def.description).description}</span>
          <b>${this.t('classes.cost', { cost: CLASS_COST_CHEVRONS })}</b>
        </button>`;
      }),
    ];
    this.classGrid.innerHTML = cards.join('');
    this.adButtons.chevron.classList.toggle('is-hidden', !canChevron);
    this.showOnly('classes');
  }

  showShop(meta: SaveData): void {
    this.lastSave = meta;
    this.shopGold.textContent = String(meta.gold);
    this.shopList.innerHTML = '';

    for (const def of META_UPGRADES) {
      const level = metaLevel(meta.meta, def.id);
      const maxed = level >= def.maxLevel;
      const cost = metaCost(def, level);
      const affordable = !maxed && meta.gold >= cost;
      const text = this.contentText(
        `meta:${def.id}`,
        def.name,
        def.description,
      );

      const row = document.createElement('div');
      row.className = 'shop-item';
      row.innerHTML = `
        <div class="shop-item__body">
          <div class="shop-item__head">
            <strong>${text.name}</strong>
            <span class="shop-item__pips">${level} / ${def.maxLevel}</span>
          </div>
          <p>${text.description}</p>
          <div class="shop-item__pips">
            ${Array.from({ length: def.maxLevel }, (_, index) => `<i class="${index < level ? 'is-on' : ''}"></i>`).join('')}
          </div>
        </div>
        <button class="shop-item__buy" data-buy="${def.id}" type="button" ${
          maxed || !affordable ? 'disabled' : ''
        }>
          ${maxed ? this.t('shop.max') : this.t('shop.price', { cost })}
        </button>
      `;
      this.shopList.appendChild(row);
    }

    this.showOnly('shop');
  }

  showCodex(
    codex: CodexData,
    tab:
      | 'general'
      | 'weapons'
      | 'enemies'
      | 'biomes'
      | 'bosses'
      | 'evolutions'
      | 'rare' = 'general',
  ): void {
    this.lastCodex = codex;
    this.codexTab = tab;
    this.renderCodex();
    this.showOnly('codex');
  }

  private renderCodex(): void {
    const codex = this.lastCodex;
    if (!codex) return;

    for (const button of this.codexTabs.querySelectorAll<HTMLElement>(
      '[data-codex-tab]',
    )) {
      button.classList.toggle(
        'is-active',
        button.dataset.codexTab === this.codexTab,
      );
    }

    const counts = this.codexCounts(codex);
    const current = counts[this.codexTab];
    this.codexProgress.textContent = this.t('codex.progress', {
      done: current.done,
      total: current.total,
    });

    switch (this.codexTab) {
      case 'general':
        this.codexContent.innerHTML = this.renderCodexGeneral();
        break;
      case 'weapons':
        this.codexContent.innerHTML = this.renderCodexWeapons(codex);
        break;
      case 'enemies':
        this.codexContent.innerHTML = this.renderCodexEnemies(codex);
        break;
      case 'biomes':
        this.codexContent.innerHTML = this.renderCodexBiomes(codex);
        break;
      case 'bosses':
        this.codexContent.innerHTML = this.renderCodexBosses(codex);
        break;
      case 'evolutions':
        this.codexContent.innerHTML = this.renderCodexEvolutions(codex);
        break;
      case 'rare':
        this.codexContent.innerHTML = this.renderCodexRare(codex);
        break;
    }
  }

  private codexCounts(codex: CodexData): Record<
    'general' | 'weapons' | 'enemies' | 'biomes' | 'bosses' | 'evolutions' | 'rare',
    { done: number; total: number }
  > {
    const weapons = WEAPONS.filter((weapon) => (codex.weapons[weapon.id] ?? 0) > 0);
    const enemies = ENEMIES.filter((enemy) => (codex.enemies[enemy.id] ?? 0) > 0);
    const biomes = BIOME_LIST.filter((biome) => codex.biomes.includes(biome.id));
    const bosses = [...BOSSES, CHAMPION].filter((boss) =>
      codex.bosses.includes(boss.id),
    );
    const evolutions = EVOLUTIONS.filter(
      (evolution) => (codex.weapons[evolution.weapon.id] ?? 0) > 0,
    );
    const rare = (codex.rareDrops ?? []).includes('quarantine_cache') ? 1 : 0;
    return {
      general: {
        done:
          weapons.length +
          enemies.length +
          biomes.length +
          bosses.length +
          evolutions.length +
          rare,
        total:
          WEAPONS.length +
          ENEMIES.length +
          BIOME_LIST.length +
          BOSSES.length +
          EVOLUTIONS.length +
          1 +
          1,
      },
      weapons: { done: weapons.length, total: WEAPONS.length },
      enemies: { done: enemies.length, total: ENEMIES.length },
      biomes: { done: biomes.length, total: BIOME_LIST.length },
      bosses: { done: bosses.length, total: BOSSES.length + 1 },
      evolutions: { done: evolutions.length, total: EVOLUTIONS.length },
      rare: { done: rare, total: 1 },
    };
  }

  private codexStats(stats: [string, string | number][]): string {
    return `<div class="codex-card__stats">${stats
      .map(
        ([label, value]) =>
          `<div><span>${label}</span><strong>${value}</strong></div>`,
      )
      .join('')}</div>`;
  }

  private codexCard(
    kind: string,
    title: string,
    description: string,
    stats: [string, string | number][] = [],
    locked = false,
    subtitle = '',
  ): string {
    if (locked) {
      return `
        <article class="codex-card codex-card--locked">
          <span class="codex-card__kind">${kind}</span>
          <strong>???</strong>
          <p>${this.t('codex.lockedHint')}</p>
        </article>
      `;
    }

    return `
      <article class="codex-card">
        <span class="codex-card__kind">${kind}</span>
        <strong>${title}</strong>
        ${subtitle ? `<span class="codex-card__subtitle">${subtitle}</span>` : ''}
        <p>${description}</p>
        ${stats.length > 0 ? this.codexStats(stats) : ''}
      </article>
    `;
  }

  private renderCodexGeneral(): string {
    const sections: [string, string][] = [
      ['codex.general.introTitle', 'codex.general.intro'],
      ['codex.general.controlsTitle', 'codex.general.controls'],
      ['codex.general.combatTitle', 'codex.general.combat'],
      ['codex.general.progressTitle', 'codex.general.progress'],
      ['codex.general.biomesTitle', 'codex.general.biomes'],
      ['codex.general.weatherTitle', 'codex.general.weather'],
      ['codex.general.tasksTitle', 'codex.general.tasks'],
      ['codex.general.tipsTitle', 'codex.general.tips'],
    ];
    return `<div class="codex__general">${sections
      .map(
        ([title, body]) => `
          <section class="codex__section">
            <h3>${this.t(title)}</h3>
            <p>${this.t(body)}</p>
          </section>
        `,
      )
      .join('')}</div>`;
  }

  private renderCodexWeapons(codex: CodexData): string {
    return `<div class="codex__grid">${WEAPONS.map((weapon) => {
      const level = codex.weapons[weapon.id] ?? 0;
      if (level <= 0) {
        return this.codexCard(this.t('codex.tab.weapons'), weapon.name, '', [], true);
      }
      const text = this.contentText(
        `weapon:${weapon.id}`,
        weapon.name,
        weapon.description,
      );
      return this.codexCard(
        this.t('codex.tab.weapons'),
        text.name,
        text.description,
        [
          [this.t('codex.stat.damage'), weapon.damage],
          [this.t('codex.stat.cooldown'), `${weapon.baseCooldown.toFixed(2)} s`],
          [this.t('codex.stat.range'), weapon.range],
          [this.t('codex.stat.count'), weapon.count],
          [this.t('codex.stat.pierce'), weapon.pierce],
          [this.t('codex.stat.levelReached'), `${level} / ${weapon.maxLevel}`],
        ],
      );
    }).join('')}</div>`;
  }

  private renderCodexEnemies(codex: CodexData): string {
    return `<div class="codex__grid">${ENEMIES.map((enemy) => {
      const kills = codex.enemies[enemy.id] ?? 0;
      if (kills <= 0) {
        return this.codexCard(this.t('codex.tab.enemies'), enemy.name, '', [], true);
      }
      const text = this.contentText(
        `enemy:${enemy.id}`,
        enemy.name,
        '',
      );
      const behavior = this.t(
        `codex.behavior.${enemy.behavior ?? 'chase'}`,
      );
      const ability =
        enemy.ability && enemy.ability !== 'none'
          ? this.t(`codex.ability.${enemy.ability}`)
          : this.t('codex.ability.none');
      return this.codexCard(
        enemy.miniBoss
          ? this.t('codex.miniBoss')
          : this.t('codex.tab.enemies'),
        text.name,
        behavior,
        [
          [this.t('codex.stat.hp'), enemy.hp],
          [this.t('codex.stat.speed'), enemy.speed],
          [this.t('codex.stat.damage'), enemy.damage],
          [this.t('codex.stat.xp'), enemy.xp],
          [this.t('codex.stat.ability'), ability],
          [this.t('codex.stat.kills'), kills],
        ],
      );
    }).join('')}</div>`;
  }

  private renderCodexBiomes(codex: CodexData): string {
    return `<div class="codex__grid">${BIOME_LIST.map((biome) => {
      if (!codex.biomes.includes(biome.id)) {
        return this.codexCard(
          this.t('codex.tab.biomes'),
          this.t(`biome.${biome.id}`),
          '',
          [],
          true,
        );
      }
      const bosses = [...BOSSES, CHAMPION].filter(
        (boss) =>
          boss.biome === biome.id && codex.bosses.includes(boss.id),
      );
      const bossNames =
        bosses.length > 0
          ? bosses
              .map((boss) =>
                this.contentName(`boss:${boss.id}`, boss.name),
              )
              .join(' / ')
          : this.t('codex.unknownBoss');
      return this.codexCard(
        this.t('codex.tab.biomes'),
        this.t(`biome.${biome.id}`),
        this.t(`codex.biome.${biome.id}.desc`),
        [
          [this.t('codex.stat.mechanics'), this.t(`codex.biome.${biome.id}.mechanics`)],
          [this.t('codex.stat.bosses'), bossNames],
        ],
      );
    }).join('')}</div>`;
  }

  private renderCodexBosses(codex: CodexData): string {
    return `<div class="codex__grid">${[...BOSSES, CHAMPION].map((boss) => {
      if (!codex.bosses.includes(boss.id)) {
        return this.codexCard(
          this.t('codex.tab.bosses'),
          boss.name,
          '',
          [],
          true,
        );
      }
      const text = this.contentText(
        `boss:${boss.id}`,
        boss.name,
        '',
      );
      const defeated = codex.bossesDefeated.includes(boss.id);
      return this.codexCard(
        this.t('codex.tab.bosses'),
        text.name,
        this.t(`codex.mechanic.${boss.mechanic}`),
        [
          [this.t('codex.stat.hp'), boss.hp],
          [this.t('codex.stat.damage'), boss.damage],
          [this.t('codex.stat.speed'), boss.speed],
          [this.t('codex.stat.armor'), boss.armor ?? 0],
          [this.t('codex.stat.biome'), this.t(`biome.${boss.biome}`)],
          [
            this.t('codex.stat.defeated'),
            defeated ? this.t('codex.yes') : this.t('codex.no'),
          ],
        ],
        false,
        text.title || boss.title,
      );
    }).join('')}</div>`;
  }

  private renderCodexEvolutions(codex: CodexData): string {
    return `<div class="codex__grid">${EVOLUTIONS.map((evolution) => {
      const discovered =
        (codex.weapons[evolution.weapon.id] ?? 0) > 0;
      const text = this.contentText(
        `evolution:${evolution.id}`,
        evolution.weapon.name,
        evolution.description,
      );
      const kind = this.t('codex.evolutions.kind');
      if (!discovered) {
        return `<article class="codex-card codex-card--locked">
          <span class="codex-card__kind">${kind}</span>
          <strong>???</strong>
          <p>${text.description}</p>
        </article>`;
      }
      const name = this.contentName(
        `weapon:${evolution.weapon.id}`,
        evolution.weapon.name,
      );
      return this.codexCard(
        kind,
        name,
        text.description,
        [
          [this.t('codex.stat.damage'), evolution.weapon.damage],
          [
            this.t('codex.stat.cooldown'),
            evolution.weapon.baseCooldown.toFixed(2),
          ],
          [this.t('codex.stat.count'), evolution.weapon.count],
          [this.t('codex.stat.pierce'), evolution.weapon.pierce],
          [this.t('codex.stat.range'), evolution.weapon.range],
        ],
        false,
        this.t('codex.evolutions.unlocked'),
      );
    }).join('')}</div>`;
  }

  private renderCodexRare(codex: CodexData): string {
    const discovered = (codex.rareDrops ?? []).includes('quarantine_cache');
    const kind = this.t('codex.tab.rare');
    if (!discovered) {
      return `<div class="codex__grid">
        <article class="codex-card codex-card--locked">
          <span class="codex-card__kind">${kind}</span>
          <strong>???</strong>
          <p>${this.t('codex.rare.cacheHint')}</p>
        </article>
      </div>`;
    }
    return `<div class="codex__grid">${this.codexCard(
      kind,
      this.t('codex.rare.cacheName'),
      this.t('codex.rare.cacheDesc'),
      [
        [this.t('codex.rare.first'), '5:00'],
        [this.t('codex.rare.next'), this.t('codex.rare.interval')],
        [this.t('codex.rare.guard'), this.t('codex.rare.guardValue')],
        [this.t('codex.rare.reward'), this.t('codex.rare.rewardValue')],
      ],
      false,
      this.t('codex.rare.unlocked'),
    )}</div>`;
  }

  showPlaying(): void {
    this.showOnly(null);
  }

  hideOverlays(): void {
    this.showOnly(null);
  }

  showPause(biome: BiomeId = 'center'): void {
    this.lastBiome = biome;
    this.pauseBiome.textContent = this.t('pause.currentBiome', {
      biome: this.t(`biome.${biome}`),
    });
    this.drawBiomeMap(biome);
    this.renderPauseLog();
    this.showOnly('pause');
  }

  resetMessageLog(): void {
    this.messageLog.length = 0;
    if (this.currentScreen === 'pause') this.renderPauseLog();
  }

  private rememberMessage(
    text: string,
    kind: 'info' | 'danger' | 'reward',
  ): void {
    this.messageLog.push({ text, kind });
    if (this.messageLog.length > 12) this.messageLog.shift();
  }

  private renderPauseLog(): void {
    this.pauseLog.replaceChildren();
    if (this.messageLog.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'pause-log__empty muted';
      empty.textContent = this.t('pause.logEmpty');
      this.pauseLog.appendChild(empty);
      return;
    }

    for (let index = this.messageLog.length - 1; index >= 0; index -= 1) {
      const message = this.messageLog[index];
      if (!message) continue;
      const item = document.createElement('li');
      item.className = `pause-log__item pause-log__item--${message.kind}`;
      item.textContent = message.text;
      this.pauseLog.appendChild(item);
    }
  }

  private drawBiomeMap(current: BiomeId): void {
    const ctx = this.pauseMapContext;
    if (!ctx) return;
    const width = this.pauseMap.width;
    const height = this.pauseMap.height;
    const nodes: Record<BiomeId, { x: number; y: number; r: number }> = {
      center: { x: width / 2, y: height / 2, r: 32 },
      industrial: { x: width * 0.22, y: height * 0.22, r: 27 },
      metro: { x: width * 0.78, y: height * 0.22, r: 27 },
      cemetery: { x: width * 0.22, y: height * 0.78, r: 27 },
      quarantine: { x: width * 0.78, y: height * 0.78, r: 27 },
      harbor: { x: width * 0.1, y: height * 0.5, r: 24 },
    };

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#101310';
    ctx.fillRect(0, 0, width, height);

    // Faint grid so the map reads as a tactical sketch.
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0.5; x < width; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0.5; y < height; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 90, 70, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.ellipse(
      width / 2,
      height / 2,
      width * 0.46,
      height * 0.46,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();

    const center = nodes.center;
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.26)';
    ctx.lineWidth = 2;
    for (const id of ['industrial', 'metro', 'cemetery', 'quarantine', 'harbor'] as const) {
      const node = nodes[id];
      ctx.beginPath();
      ctx.moveTo(center.x, center.y);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();
    }

    // Arrows from the current biome toward every other biome.
    for (const id of Object.keys(nodes) as BiomeId[]) {
      if (id === current) continue;
      const from = nodes[current];
      const to = nodes[id];
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy) || 1;
      const ux = dx / distance;
      const uy = dy / distance;
      const ax = from.x + ux * (from.r + 10);
      const ay = from.y + uy * (from.r + 10);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillStyle = 'rgba(242, 106, 46, 0.85)';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const id of Object.keys(nodes) as BiomeId[]) {
      const node = nodes[id];
      const active = id === current;
      ctx.save();
      if (active) {
        ctx.shadowColor = 'rgba(242, 106, 46, 0.7)';
        ctx.shadowBlur = 18;
      }
      ctx.fillStyle = active ? '#f26a2e' : '#1a1d18';
      ctx.strokeStyle = active ? '#e6ddc4' : 'rgba(230, 221, 196, 0.42)';
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = active ? '#171913' : '#e6ddc4';
      ctx.font = `${active ? '600 10px' : '500 9px'} "IBM Plex Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.t(`biomeShort.${id}`), node.x, node.y);
    }

    if (current !== 'center') {
      ctx.fillStyle = 'rgba(242, 106, 46, 0.9)';
      ctx.font = '500 10px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        this.t('pause.youAreHere'),
        nodes[current].x,
        nodes[current].y + nodes[current].r + 13,
      );
    }
  }

  showSettings(settings: GameSettings): void {
    this.lastSettings = settings;
    const music = this.root.querySelector<HTMLInputElement>(
      '[data-setting="music"]',
    );
    const sfx = this.root.querySelector<HTMLInputElement>(
      '[data-setting="sfx"]',
    );
    const shake = this.root.querySelector<HTMLInputElement>(
      '[data-setting="screenShake"]',
    );
    const damage = this.root.querySelector<HTMLInputElement>(
      '[data-setting="damageNumbers"]',
    );
    const flash = this.root.querySelector<HTMLInputElement>(
      '[data-setting="flashReduction"]',
    );
    const particles = this.root.querySelector<HTMLInputElement>(
      '[data-setting="particles"]',
    );
    const uiScale = this.root.querySelector<HTMLInputElement>(
      '[data-setting="uiScale"]',
    );
    const colorblind = this.root.querySelector<HTMLInputElement>(
      '[data-setting="colorblind"]',
    );
    const quality = this.root.querySelector<HTMLSelectElement>(
      '[data-setting="quality"]',
    );
    const language = this.root.querySelector<HTMLSelectElement>(
      '[data-setting="language"]',
    );

    if (music) music.value = String(Math.round(settings.music * 100));
    if (sfx) sfx.value = String(Math.round(settings.sfx * 100));
    if (shake) shake.checked = settings.screenShake;
    if (damage) damage.checked = settings.damageNumbers;
    if (flash) flash.checked = settings.flashReduction;
    if (particles) particles.value = String(Math.round(settings.particleDensity * 100));
    if (uiScale) uiScale.value = String(Math.round(settings.uiScale * 100));
    if (colorblind) colorblind.checked = settings.colorblind;
    if (quality) quality.value = settings.quality;
    if (language) language.value = settings.language;

    this.settingsValues.music.textContent = String(
      Math.round(settings.music * 100),
    );
    this.settingsValues.sfx.textContent = String(
      Math.round(settings.sfx * 100),
    );
    this.settingsValues.particles.textContent = String(
      Math.round(settings.particleDensity * 100),
    );
    this.settingsValues.uiScale.textContent = String(
      Math.round(settings.uiScale * 100),
    );
    this.setColorblind(settings.colorblind);
    this.setUiScale(settings.uiScale);
    this.showOnly('settings');
  }

  private emitSettings(): void {
    const music = this.root.querySelector<HTMLInputElement>(
      '[data-setting="music"]',
    );
    const sfx = this.root.querySelector<HTMLInputElement>(
      '[data-setting="sfx"]',
    );
    const shake = this.root.querySelector<HTMLInputElement>(
      '[data-setting="screenShake"]',
    );
    const damage = this.root.querySelector<HTMLInputElement>(
      '[data-setting="damageNumbers"]',
    );
    const flash = this.root.querySelector<HTMLInputElement>(
      '[data-setting="flashReduction"]',
    );
    const particles = this.root.querySelector<HTMLInputElement>(
      '[data-setting="particles"]',
    );
    const uiScale = this.root.querySelector<HTMLInputElement>(
      '[data-setting="uiScale"]',
    );
    const colorblind = this.root.querySelector<HTMLInputElement>(
      '[data-setting="colorblind"]',
    );
    const quality = this.root.querySelector<HTMLSelectElement>(
      '[data-setting="quality"]',
    );
    const language = this.root.querySelector<HTMLSelectElement>(
      '[data-setting="language"]',
    );
    if (
      !music ||
      !sfx ||
      !shake ||
      !damage ||
      !flash ||
      !particles ||
      !uiScale ||
      !colorblind ||
      !quality ||
      !language
    ) {
      return;
    }

    const settings: GameSettings = {
      music: Number(music.value) / 100,
      sfx: Number(sfx.value) / 100,
      screenShake: shake.checked,
      damageNumbers: damage.checked,
      particleDensity: Number(particles.value) / 100,
      flashReduction: flash.checked,
      uiScale: Number(uiScale.value) / 100,
      colorblind: colorblind.checked,
      quality: quality.value as GraphicsQuality,
      language: language.value as Language,
    };
    this.lastSettings = settings;
    this.settingsValues.music.textContent = music.value;
    this.settingsValues.sfx.textContent = sfx.value;
    this.settingsValues.particles.textContent = particles.value;
    this.settingsValues.uiScale.textContent = uiScale.value;
    this.callbacks.onSettingsChange(settings);
  }

  setUiScale(scale: number): void {
    document.documentElement.style.setProperty(
      '--ui-scale',
      String(Math.max(0.85, Math.min(1.2, scale))),
    );
  }

  setColorblind(enabled: boolean): void {
    this.root.classList.toggle('is-colorblind', enabled);
  }

  setMuted(muted: boolean): void {
    this.mutedState = muted;
    this.soundToggle.textContent = muted ? '🔇' : '🔊';
    this.soundToggle.classList.toggle('is-muted', muted);
    this.soundToggle.setAttribute('aria-pressed', String(muted));
    this.soundToggle.setAttribute(
      'aria-label',
      muted ? this.t('hud.unmute') : this.t('hud.mute'),
    );
  }

  showLevelUp(
    offers: UpgradeOffer[],
    level: number,
    variant: 'levelup' | 'taskReward' = 'levelup',
    canReroll = false,
  ): void {
    this.currentOffers = offers;
    this.lastOffers = offers;
    this.lastLevel = level;
    this.lastVariant = variant;
    this.levelUpLevel.textContent = String(level);
    if (variant === 'taskReward') {
      this.levelUpEyebrowText.textContent = this.t('levelup.completed');
      this.levelUpLevel.textContent = '';
      this.levelUpTitle.textContent = this.t('levelup.chooseReward');
      this.levelUpHint.textContent = this.t('levelup.press');
    } else {
      this.levelUpEyebrowText.textContent = this.t('levelup.level');
      this.levelUpLevel.textContent = String(level);
      this.levelUpTitle.textContent = this.t('levelup.chooseUpgrade');
      this.levelUpHint.textContent = this.t('levelup.press');
    }
    this.cards.innerHTML = '';

    offers.forEach((offer, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      if (offer.def.kind === 'evolution') {
        card.classList.add('card--evolution');
      }
      card.setAttribute('data-upgrade', offer.def.id);
      if (offer.disabled) {
        card.disabled = true;
        card.classList.add('card--locked');
      }

      const content = this.contentText(
        offer.def.id,
        offer.def.name,
        offer.def.description,
      );
      const biomeLabel = offer.taskBiomes
        ?.map((biome) => this.t(`biomeShort.${biome}`))
        .join(' + ');
      const kindKey =
        offer.def.kind === 'weapon'
          ? 'levelup.kind.weapon'
          : offer.def.kind === 'passive'
            ? 'levelup.kind.passive'
            : offer.def.kind === 'medal'
              ? 'levelup.kind.medal'
              : offer.def.kind === 'task'
                ? 'levelup.kind.task'
                : offer.def.kind === 'ability'
                  ? 'levelup.kind.ability'
                  : offer.def.kind === 'taskReward'
                    ? 'levelup.kind.taskReward'
                    : offer.def.kind === 'evolution'
                      ? 'levelup.kind.evolution'
                      : 'levelup.kind.bonus';
      const kindLabel = this.t(kindKey);

      const levelLabel =
        offer.def.kind === 'task'
          ? this.t('levelup.medalCost', { count: offer.costMedals ?? 0 })
          : offer.def.kind === 'ability'
            ? this.t('levelup.new')
            : offer.def.kind === 'evolution'
              ? this.t('levelup.evolution')
              : offer.def.kind === 'bonus' ||
                  offer.def.kind === 'medal' ||
                  offer.def.kind === 'taskReward'
                ? this.t('levelup.reward')
                : offer.currentLevel === 0
                  ? this.t('levelup.new')
                  : this.t('levelup.levelShort', {
                      current: offer.currentLevel,
                      next: offer.nextLevel,
                    });

      card.innerHTML = `
        <span class="card__top">
          <span class="card__kind">${kindLabel}</span>
          <span class="card__key" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
        </span>
        <span class="card__name">${content.name}</span>
        <span class="card__level">${levelLabel}</span>
        ${biomeLabel ? `<span class="card__biomes">${this.t('levelup.taskBiomes', { biomes: biomeLabel })}</span>` : ''}
        <p class="card__desc">${content.description}</p>
        ${offer.disabled && offer.lockText ? `<span class="card__lock">${offer.lockText}</span>` : ''}
      `;
      card.addEventListener('click', () => {
        this.callbacks.onChooseUpgrade(offer.def.id);
      });
      this.cards.appendChild(card);
    });

    this.canRerollNow = canReroll && variant === 'levelup';
    this.adButtons.reroll.classList.toggle('is-hidden', !this.canRerollNow);
    this.showOnly('levelup');
  }

  showTaskReward(offers: UpgradeOffer[]): void {
    this.showLevelUp(offers, 0, 'taskReward');
  }

  showReviveOffer(): void {
    this.showOnly('revive');
  }

  /** Blocks both revive buttons while the ad is loading. */
  setRevivePending(pending: boolean): void {
    const watch = this.root.querySelector<HTMLButtonElement>('[data-action="ad-revive"]');
    const skip = this.root.querySelector<HTMLButtonElement>(
      '[data-action="ad-revive-skip"]',
    );
    if (watch) watch.disabled = pending;
    if (skip) skip.disabled = pending;
  }

  hideAdOffer(action: 'doubleGold' | 'reroll' | 'chevron'): void {
    this.adButtons[action].classList.add('is-hidden');
  }

  showTutorialHint(text: string): void {
    this.tutorialText.textContent = text;
    this.tutorialRoot.classList.remove('is-hidden');
  }

  hideTutorialHint(): void {
    this.tutorialRoot.classList.add('is-hidden');
  }

  private async copySupportEmail(): Promise<void> {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      this.showToast(this.t('support.copied'), 'reward');
    } catch {
      this.showToast(this.t('support.copyFailed'), 'danger');
    }
  }

  updateGameOverGold(totalGold: number, earned: number): void {
    this.resultGold.textContent = String(totalGold);
    this.resultEarned.textContent = String(earned);
  }

  showGameOver(summary: GameOverSummary, canDoubleGold = false): void {
    this.lastGameOver = summary;
    this.statsReturn = 'gameover';
    this.resultTime.textContent = formatTime(summary.time);
    this.resultKills.textContent = String(summary.kills);
    this.resultLevel.textContent = String(summary.level);
    this.resultEarned.textContent = String(summary.earned);
    this.resultGold.textContent = String(summary.totalGold);
    this.resultBest.textContent = formatTime(summary.bestTime);
    this.adButtons.doubleGold.classList.toggle('is-hidden', !canDoubleGold);
    this.showOnly('gameover');
  }

  showVictory(summary: VictorySummary): void {
    this.lastVictory = summary;
    this.statsReturn = 'victory';
    this.victoryStage.textContent =
      summary.mode === 'normal'
        ? String(summary.stage)
        : `${summary.stage} · ${this.t(`mode.${summary.mode}`)}`;
    this.victoryTime.textContent = formatTime(summary.time);
    this.victoryKills.textContent = String(summary.kills);
    this.victoryBosses.textContent = String(summary.bosses);
    this.victorySubtitle.textContent =
      summary.mode === 'light'
        ? this.t('victory.subtitleLight')
        : summary.hardcoreUnlocked
          ? this.t('victory.subtitleHardcore')
          : this.t('victory.subtitle');
    this.showOnly('victory');
  }

  updateTask(state: TaskHudState): void {
    if (!state.unlocked) {
      this.taskPanel.classList.add('is-hidden');
      return;
    }

    this.taskPanel.classList.remove('is-hidden');
    this.taskMedals.textContent = this.t('hud.medals', { count: state.medals });
    this.taskCompleted.textContent = this.t('hud.completed', {
      count: state.completed,
    });

    if (!state.active) {
      this.taskPanel.classList.add('is-idle');
      this.taskName.textContent = this.t('hud.tasksUnlocked');
      this.taskProgress.textContent = this.t('hud.needMedals', {
        count: TASK_COST_MEDALS,
      });
      this.taskFill.style.width = '0%';
      return;
    }

    this.taskPanel.classList.remove('is-idle');
    const taskName = this.contentText(
      `task:${state.active.id}`,
      state.active.name,
      state.active.description,
    ).name;
    const biomeLabel = state.active.biomes
      .map((biome) => this.t(`biomeShort.${biome}`))
      .join(' + ');
    this.taskName.textContent = `${taskName} · ${biomeLabel}`;
    this.taskProgress.textContent = `${state.active.progress} / ${state.active.target}`;
    this.taskFill.style.width = `${Math.min(
      100,
      (state.active.progress / state.active.target) * 100,
    )}%`;
  }

  updateBoss(state: BossHudState, playerX: number, playerY: number): void {
    const active = state.active;

    if (!active) {
      this.bossPanel.classList.add('is-timer');
      this.bossPanel.classList.remove('is-danger', 'is-enraged');
      if (state.finished) {
        this.bossPanel.classList.add('is-hidden');
        return;
      }
      this.bossPanel.classList.remove('is-hidden');
      this.bossName.textContent = state.nextIsFinal
        ? this.t('hud.champion')
        : this.t('hud.bossThrough');
      this.bossStatus.textContent = formatTime(state.nextBossIn);
      this.bossFill.style.width = '0%';
      this.bossDistance.textContent = state.nextIsFinal
        ? this.t('hud.finalFight')
        : state.defeated > 0
          ? this.t('hud.defeated', { count: state.defeated })
          : '';
      this.bossTimer.textContent = this.t('hud.biome', {
        biome: this.t(`biome.${state.nextBiomeId}`),
      });
      return;
    }

    const distance = Math.hypot(active.x - playerX, active.y - playerY);
    this.bossPanel.classList.remove('is-timer');
    this.bossPanel.classList.toggle('is-danger', active.noticed && !active.enraged);
    this.bossPanel.classList.toggle('is-enraged', active.enraged);
    this.bossName.textContent = this.contentName(
      `boss:${active.defId}`,
      active.name,
    );
    this.bossStatus.textContent =
      active.phase === 3
        ? this.t('hud.phase3')
        : active.phase === 2
          ? this.t('hud.phase2')
          : active.enraged
            ? this.t('hud.rage')
            : active.noticed
              ? this.t('hud.fight')
              : this.t('hud.reachMarker');
    this.bossFill.style.width = `${Math.max(
      0,
      Math.min(100, (active.hp / active.maxHp) * 100),
    )}%`;
    this.bossDistance.textContent =
      `${this.t(`biome.${active.biomeId}`)} · ` +
      this.t('hud.meters', { value: Math.max(0, Math.round(distance / 10)) });
    this.bossTimer.textContent = this.t('hud.bossNumber', {
      count: state.defeated + 1,
    });
  }

  showToast(
    message: string,
    kind: 'info' | 'danger' | 'reward' = 'info',
  ): void {
    this.rememberMessage(message, kind);
    this.toast.textContent = message;
    this.toast.className = `toast toast--${kind}`;
    this.toast.style.borderColor = '';
    this.toast.style.boxShadow = '';
    if (this.toastTimer !== undefined) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.add('is-hidden');
      this.toastTimer = undefined;
    }, 5200);
  }

  showAchievements(
    save: SaveData,
    filter:
      | 'all'
      | 'zombies'
      | 'bosses'
      | 'weapons'
      | 'biomes'
      | 'weather'
      | 'hardcore'
      | 'light'
      | 'daily'
      | 'progress'
      | 'rare'
      | undefined = undefined,
  ): void {
    this.lastAchievements = save;
    if (filter) this.achievementFilter = filter;
    this.renderAchievements(save);
    this.showOnly('achievements');
  }

  setAbilityArmed(armed: boolean): void {
    this.abilityButton.classList.toggle('is-armed', armed);
  }

  updateClassAbility(hud: ClassAbilityHud, armed: boolean): void {
    if (hud.classId === 'none') {
      this.abilityButton.classList.add('is-hidden');
      return;
    }
    this.abilityButton.classList.remove('is-hidden');
    const rank = hud.rank > 0 ? ` · R${hud.rank}` : '';
    this.abilityName.textContent =
      this.contentName(`class:${hud.classId}`, hud.name) + rank;
    this.abilityButton.classList.toggle('is-armed', armed);
    this.abilityButton.classList.toggle('is-ready', hud.ready);
    if (hud.pending) {
      this.abilityStatus.textContent = this.t('ability.pending');
    } else if (!hud.ready) {
      this.abilityStatus.textContent = formatTime(hud.cooldown);
    } else if (hud.maxCharges > 0) {
      this.abilityStatus.textContent = `${hud.charges}/${hud.maxCharges}`;
    } else if (armed) {
      this.abilityStatus.textContent = this.t('ability.armed');
    } else {
      this.abilityStatus.textContent = 'Q';
    }
  }

  setDailyReady(count: number): void {
    this.dailyBadge.textContent = String(count);
    this.dailyBadge.classList.toggle('is-hidden', count <= 0);
    this.dailyHudCount.textContent = String(count);
    this.dailyHud.classList.toggle('is-hidden', count <= 0);
  }

  playDailyReward(gold: number, medals: number): void {
    if (this.dailyRewardTimer !== undefined) {
      window.clearTimeout(this.dailyRewardTimer);
    }
    this.dailyReward.textContent = this.t(
      gold > 0 ? 'daily.rewardClaimed' : 'daily.rewardClaimedMedals',
      { gold, medals },
    );
    this.dailyReward.classList.remove('is-hidden');
    this.dailyReward.classList.remove('is-pop');
    void this.dailyReward.offsetWidth;
    this.dailyReward.classList.add('is-pop');
    this.dailyRewardTimer = window.setTimeout(() => {
      this.dailyReward.classList.add('is-hidden');
      this.dailyRewardTimer = undefined;
    }, 1400);
  }

  showDaily(save: SaveData): void {
    this.lastDaily = save;
    this.renderDaily(save);
    this.showOnly('daily');
  }

  private renderDaily(save: SaveData): void {
    const tasks = dailyForDate(save.daily.date);
    const weekly = normalizeWeekly(save.weekly);
    const contract = contractForWeek();
    const contractText = this.contentText(
      `contract:${contract.id}`,
      contract.name,
      contract.description,
    );
    const modifiers = contract.modifierIds
      .map((id) => this.t(`stage.${id}`))
      .join(' · ');
    const contractStatus = weekly.claimed
      ? this.t('daily.contractDone')
      : weekly.active
        ? this.t('daily.contractActive')
        : this.t('daily.contractTake');
    const contractButton = weekly.claimed
      ? `<button class="btn btn--ghost" type="button" disabled>${contractStatus}</button>`
      : `<button class="btn ${weekly.active ? 'btn--ghost' : 'btn--primary'}" data-contract-action="${weekly.active ? 'off' : 'on'}" type="button">${contractStatus}</button>`;
    const contractCard = `
      <article class="daily-contract ${weekly.active ? 'is-active' : ''} ${weekly.claimed ? 'is-claimed' : ''}">
        <span>${this.t('daily.contract')}</span>
        <strong>${contractText.name}</strong>
        <p>${contractText.description}</p>
        <div class="daily-contract__mods">${this.t('daily.contractMods', { mods: modifiers })}</div>
        <small>${this.t('daily.contractReward', {
          gold: contract.rewardGold,
          medals: contract.rewardMedals,
        })}</small>
        ${contractButton}
      </article>
    `;
    this.dailyStreak.textContent = this.t('daily.streak', {
      days: save.dailyStreak,
    });
    if (tasks.length === 0) {
      this.dailyContent.innerHTML = `${contractCard}<p class="muted">${this.t('daily.empty')}</p>`;
      return;
    }
    this.dailyContent.innerHTML = `${contractCard}<div class="daily__grid">${tasks
      .map((task) => {
        const progress = save.daily.progress[task.id] ?? 0;
        const completed = progress >= task.target;
        const claimed = save.daily.claimed.includes(task.id);
        const noGold = save.daily.lightTasks.includes(task.id);
        const status = claimed
          ? this.t('daily.claimed')
          : completed
            ? this.t('daily.claim')
            : this.t('daily.inProgress');
        return `
          <article class="daily-task ${claimed ? 'is-claimed' : completed ? 'is-ready' : ''}">
            <span>${this.t(`biomeShort.${task.biome}`)}</span>
            <strong>${this.t(task.metric === 'kills' ? 'codex.dailyKills' : 'codex.dailyXp')}</strong>
            <div class="daily-task__progress">${this.t('daily.target', { progress: Math.min(progress, task.target), target: task.target })}</div>
            <div class="daily-task__bar"><i style="width:${Math.min(100, (progress / task.target) * 100)}%"></i></div>
            <small>${this.t(noGold ? 'daily.rewardMedals' : 'daily.reward', { gold: noGold ? 0 : task.gold, medals: task.medals })}</small>
            <button class="btn ${claimed ? 'btn--ghost' : 'btn--primary'}" data-claim-daily="${task.id}" type="button" ${
              !completed || claimed ? 'disabled' : ''
            }>${status}</button>
          </article>
        `;
      })
      .join('')}</div>`;
  }

  private renderAchievements(save: SaveData): void {
    for (const button of this.achievementsTabs.querySelectorAll<HTMLElement>(
      '[data-achievement-filter]',
    )) {
      button.classList.toggle(
        'is-active',
        button.dataset.achievementFilter === this.achievementFilter,
      );
    }

    const unlocked = totalTiersUnlocked(save);
    const total = totalTiersAvailable();
    const maxRank = rankIndexForTiers(unlocked);
    const selectedRank =
      save.titleIndex >= 0
        ? Math.min(save.titleIndex, maxRank)
        : maxRank;
    this.achievementsProgress.textContent = this.t('achievement.progress', {
      done: unlocked,
      total,
    });
    this.achievementsRank.textContent = this.t('achievement.rank', {
      rank: this.rankForTiers(selectedRank),
    });
    this.titleSelect.innerHTML = Array.from(
      { length: maxRank + 1 },
      (_, index) =>
        `<option value="${index}">${this.t(`achievement.rank.${index}`)}</option>`,
    ).join('');
    this.titleSelect.value = String(selectedRank);

    const visible = ACHIEVEMENTS.filter((achievement) => {
      if (this.achievementFilter === 'all') return true;
      if (this.achievementFilter === 'progress') {
        return (
          achievement.category === 'victories' ||
          achievement.category === 'tasks' ||
          achievement.category === 'medals' ||
          achievement.category === 'coins'
        );
      }
      return achievement.category === this.achievementFilter;
    });

    this.achievementsContent.innerHTML = `<div class="achievements__grid">${visible
      .map((achievement) => this.achievementCard(achievement, save))
      .join('')}</div>`;
  }

  private rankForTiers(index: number): string {
    return this.t(`achievement.rank.${index}`);
  }

  private achievementTitle(achievement: AchievementDef): string {
    let title = achievement.contentId
      ? this.contentName(achievement.contentId, achievement.name)
      : achievement.nameKey
        ? this.t(achievement.nameKey)
        : this.t(`achievement.category.${achievement.category}`);
    if (achievement.id.startsWith('weapon-level:')) {
      title = `${title} · ${this.t('achievement.weaponLevelSuffix')}`;
    } else if (achievement.id.startsWith('weapon-damage:')) {
      title = `${title} · ${this.t('achievement.weaponDamageSuffix')}`;
    } else if (achievement.id.startsWith('biome-time:')) {
      title = `${title} · ${this.t('achievement.biomeTimeSuffix')}`;
    }
    return title;
  }

  private achievementCard(
    achievement: AchievementDef,
    save: SaveData,
  ): string {
    const value = achievement.value(save);
    const achieved = achievedTiers(achievement, save);
    const title = this.achievementTitle(achievement);
    const category = this.t(`achievement.category.${achievement.category}`);
    const nextThreshold =
      achieved < achievement.thresholds.length
        ? achievement.thresholds[achieved]
        : achievement.thresholds[achievement.thresholds.length - 1];
    const percent =
      achieved >= achievement.thresholds.length
        ? 100
        : Math.max(0, Math.min(100, (value / nextThreshold) * 100));

    const tiers = achievement.thresholds
      .map((threshold, index) => {
        const tier = ACHIEVEMENT_TIERS[index] ?? ACHIEVEMENT_TIERS[0];
        const done = achieved > index;
        const next = achieved === index;
        const remaining = Math.max(0, threshold - value);
        return `
        <div class="achievement-tier ${done ? 'is-done' : ''} ${next ? 'is-next' : ''}">
          <i style="background:${tier.color}"></i>
          <span>${this.t(`tier.${tier.id}`)}</span>
          <b>${value} / ${threshold}</b>
          <em>${done ? '✓' : `−${remaining}`}</em>
        </div>
      `;
      })
      .join('');

    return `
      <article class="achievement-card">
        <header class="achievement-card__head">
          <span>${category}</span>
          <strong>${title}</strong>
          <b>${achieved === 0 ? this.t('achievement.locked') : this.t(`tier.${ACHIEVEMENT_TIERS[Math.max(0, achieved - 1)].id}`)}</b>
        </header>
        <div class="achievement-card__bar">
          <i style="width:${percent}%; background:${ACHIEVEMENT_TIERS[Math.max(0, achieved - 1)].color}"></i>
        </div>
        <div class="achievement-card__tiers">${tiers}</div>
      </article>
    `;
  }

  showAchievementUnlocks(
    unlocks: AchievementUnlock[],
    newRank?: number,
  ): void {
    if (unlocks.length === 0 && newRank === undefined) return;
    this.achievementToastQueue.push(...unlocks);
    if (newRank !== undefined) this.achievementNewRank = newRank;
    this.flushAchievementToast();
  }

  private flushAchievementToast(): void {
    if (this.achievementToastTimer !== undefined) return;
    const unlock = this.achievementToastQueue.shift();
    if (!unlock) return;

    if (this.toastTimer !== undefined) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = undefined;
    }

    const name = this.achievementTitle(unlock.achievement);
    const tierName = this.t(`tier.${unlock.tier.id}`);
    let text = this.t('toast.achievementUnlocked', {
      name,
      tier: tierName,
    });
    if (this.achievementNewRank !== undefined) {
      text += ` · ${this.t('toast.newTitle', {
        rank: this.t(`achievement.rank.${this.achievementNewRank}`),
      })}`;
      this.achievementNewRank = undefined;
    }

    this.rememberMessage(text, 'reward');
    this.toast.textContent = text;
    this.toast.className = 'toast toast--achievement';
    this.toast.style.borderColor = unlock.tier.color;
    this.toast.style.boxShadow = `0 0 30px ${unlock.tier.color}55`;
    this.achievementToastTimer = window.setTimeout(() => {
      this.toast.classList.add('is-hidden');
      this.toast.style.borderColor = '';
      this.toast.style.boxShadow = '';
      this.achievementToastTimer = undefined;
      this.flushAchievementToast();
    }, 3600);
  }

  setRunStats(summary: RunStatsSummary): void {
    this.lastRunStats = summary;
  }

  showRunStats(summary: RunStatsSummary): void {
    this.lastRunStats = summary;
    this.renderRunStats(summary);
    this.showOnly('stats');
  }

  private closeRunStats(): void {
    if (this.statsReturn === 'victory' && this.lastVictory) {
      this.showVictory(this.lastVictory);
    } else if (this.lastGameOver) {
      this.showGameOver(this.lastGameOver);
    }
  }

  private renderRunStats(summary: RunStatsSummary): void {
    const stat = (label: string, value: string | number): string =>
      `<div class="stat-box"><span>${label}</span><strong>${value}</strong></div>`;
    const section = (title: string, body: string): string =>
      `<section class="stats__section"><h3>${title}</h3>${body}</section>`;

    const combat = `<div class="stats__grid">${[
      stat(this.t('stats.damageDealt'), Math.round(summary.damageDealt)),
      stat(this.t('stats.damageTaken'), Math.round(summary.damageTaken)),
      stat(this.t('stats.healing'), Math.round(summary.healingDone)),
      stat(this.t('stats.gold'), summary.goldEarned),
    ].join('')}</div>`;

    const biomeRows = BIOME_LIST.filter(
      (biome) =>
        (summary.timeByBiome[biome.id] ?? 0) > 0 ||
        (summary.killsByBiome[biome.id] ?? 0) > 0,
    )
      .map(
        (biome) =>
          `<div class="stats__row"><strong>${this.t(`biome.${biome.id}`)}</strong><span>${this.t('stats.biomeTime', { time: formatTime(summary.timeByBiome[biome.id] ?? 0) })} · ${this.t('stats.biomeKills', { count: Math.floor(summary.killsByBiome[biome.id] ?? 0) })} · ${this.t('stats.biomeXp', { xp: Math.round(summary.xpByBiome[biome.id] ?? 0) })}</span></div>`,
      )
      .join('');
    const biomes = biomeRows
      ? `<div class="stats__list">${biomeRows}</div>`
      : `<p class="muted">${this.t('stats.none')}</p>`;

    const enemyRows = ENEMIES.filter(
      (enemy) => (summary.killsByType[enemy.id] ?? 0) > 0,
    )
      .map((enemy) => {
        const name = this.contentName(`enemy:${enemy.id}`, enemy.name);
        return `<div class="stats__row"><strong>${name}</strong><span>${Math.floor(summary.killsByType[enemy.id] ?? 0)}</span></div>`;
      })
      .join('');
    const enemies = enemyRows
      ? `<div class="stats__list">${enemyRows}</div>`
      : `<p class="muted">${this.t('stats.none')}</p>`;

    const weapons = summary.weapons
      .map(
        (weapon) =>
          `<div class="stats__row"><strong>${this.contentName(`weapon:${weapon.id}`, WEAPON_BY_ID.get(weapon.id)?.name ?? weapon.id)}</strong><span>${this.t('stats.weaponLevel', { level: weapon.level })}</span></div>`,
      )
      .join('');

    this.statsContent.innerHTML = `
      <div class="stats__grid stats__grid--main">
        ${stat(this.t('stats.time'), formatTime(summary.time))}
        ${stat(this.t('stats.kills'), summary.kills)}
        ${stat(this.t('stats.level'), summary.level)}
        ${stat(this.t('stats.bosses'), summary.bosses)}
      </div>
      ${section(this.t('stats.combat'), combat)}
      ${section(this.t('stats.byBiome'), biomes)}
      ${section(this.t('stats.byEnemy'), enemies)}
      ${section(this.t('stats.weapons'), weapons ? `<div class="stats__list">${weapons}</div>` : `<p class="muted">${this.t('stats.none')}</p>`)}
    `;
  }

  updateSupply(
    drop: { x: number; y: number; expiresAt: number } | null,
    playerX: number,
    playerY: number,
    now: number,
  ): void {
    if (!drop || now > drop.expiresAt) {
      this.supplyHint.classList.add('is-hidden');
      return;
    }
    const distance = Math.max(
      0,
      Math.round(Math.hypot(drop.x - playerX, drop.y - playerY) / 10),
    );
    const text = this.t('hud.supply', { distance });
    if (this.supplyHint.textContent !== text) {
      this.supplyHint.textContent = text;
    }
    this.supplyHint.classList.remove('is-hidden');
  }

  updateHud(run: RunState, health: { hp: number; maxHp: number } | null): void {
    const hp = health?.hp ?? 0;
    const maxHp = health?.maxHp ?? 100;

    this.timer.textContent = formatTime(run.time);
    this.level.textContent = String(run.level);
    this.kills.textContent = String(run.kills);
    this.worldPhase.textContent = this.t(`day.${run.dayPhase}`);
    this.worldWeather.textContent = this.t(`weather.${run.weather}`);
    this.worldBiome.textContent = this.t(`biome.${run.biome}`);
    const modeLabel = run.mode === 'normal' ? '' : this.t(`mode.${run.mode}`);
    this.worldMode.textContent = modeLabel;
    this.worldMode.className = `hud__world-mode is-${run.mode}`;
    this.worldMode.classList.toggle('is-hidden', modeLabel.length === 0);
    this.worldModeDot.classList.toggle('is-hidden', modeLabel.length === 0);
    this.worldNoGold.classList.toggle('is-hidden', run.mode !== 'light');
    this.edgeWarning.classList.toggle('is-hidden', !run.edgeActive);
    this.edgeVignette.classList.toggle('is-hidden', !run.edgeActive);
    if (run.edgeActive) {
      this.edgeDistance.textContent = this.t('hud.edgeDistance', {
        distance: Math.max(0, Math.ceil(run.edgeSafeDistance / 10)),
      });
      this.edgeVignette.style.opacity = String(
        0.35 + run.edgeDepth * 0.65,
      );
    }
    this.xpFill.style.width = `${Math.min(100, (run.xp / run.xpToNext) * 100)}%`;
    this.hpFill.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
    this.hpText.textContent = `${Math.ceil(hp)} / ${Math.round(maxHp)}`;

    const visibleWeapons = this.touchEnabled
      ? run.weapons.slice(0, 3)
      : run.weapons;
    const hiddenWeapons = run.weapons.length - visibleWeapons.length;
    const weapons =
      visibleWeapons
        .map((weapon) => {
          const def = WEAPON_BY_ID.get(weapon.defId);
          const name = this.contentName(
            `weapon:${weapon.defId}`,
            def?.name ?? weapon.defId,
          );
          const evolved =
            !this.touchEnabled &&
            EVOLUTIONS.some(
              (evolution) => evolution.weapon.id === weapon.defId,
            );
          return `${evolved ? '★ ' : ''}${name} ${weapon.level}`;
        })
        .join(' · ') + (hiddenWeapons > 0 ? ` · +${hiddenWeapons}` : '');
    if (this.weapons.textContent !== weapons) this.weapons.textContent = weapons;
  }

  private showOnly(screen: ScreenName | null): void {
    this.currentScreen = screen;
    if (screen !== 'pause') this.confirmExit.classList.add('is-hidden');
    if (screen !== 'settings') this.confirmReset.classList.add('is-hidden');
    if (screen !== null) {
      this.edgeWarning.classList.add('is-hidden');
      this.edgeVignette.classList.add('is-hidden');
    }
    this.brandMark.classList.toggle(
      'is-hidden',
      screen === 'menu' || screen === null,
    );
    for (const [name, elementNode] of Object.entries(this.screens)) {
      elementNode.classList.toggle('is-hidden', name !== screen);
    }
    const hideHud =
      screen === 'menu' ||
      screen === 'shop' ||
      screen === 'settings' ||
      screen === 'codex' ||
      screen === 'stats' ||
      screen === 'achievements' ||
      screen === 'daily' ||
      screen === 'classes' ||
      screen === 'gameover' ||
      screen === 'victory';
    this.hud.classList.toggle('is-hidden', hideHud);
    this.touchZone.classList.toggle(
      'is-hidden',
      !(screen === null && this.touchEnabled),
    );
    if (screen !== null) this.resetTouch();
  }

  private readonly onTouchDown = (event: PointerEvent): void => {
    if (this.touchPointer !== null) return;
    if (event.pointerType === 'mouse') return;

    event.preventDefault();
    this.touchPointer = event.pointerId;
    this.touchOriginX = event.clientX;
    this.touchOriginY = event.clientY;
    const rect = this.touchZone.getBoundingClientRect();
    this.touchBaseX = event.clientX - rect.left;
    this.touchBaseY = event.clientY - rect.top;

    this.touchStick.classList.remove('is-hidden');
    this.touchStick.style.left = `${this.touchBaseX}px`;
    this.touchStick.style.top = `${this.touchBaseY}px`;
    this.setTouchKnob(0, 0);
    this.touchZone.setPointerCapture(event.pointerId);
    this.callbacks.onVirtualAxis(0, 0);
  };

  private readonly onTouchMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.touchPointer) return;
    event.preventDefault();

    let dx = event.clientX - this.touchOriginX;
    let dy = event.clientY - this.touchOriginY;
    const distance = Math.hypot(dx, dy);
    if (distance > TOUCH_RADIUS) {
      const scale = TOUCH_RADIUS / distance;
      dx *= scale;
      dy *= scale;
    }

    this.setTouchKnob(dx, dy);
    const nx = dx / TOUCH_RADIUS;
    const ny = dy / TOUCH_RADIUS;
    if (Math.hypot(nx, ny) < TOUCH_DEADZONE) {
      this.callbacks.onVirtualAxis(0, 0);
    } else {
      this.callbacks.onVirtualAxis(nx, ny);
    }
  };

  private readonly onTouchUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.touchPointer) return;
    this.resetTouch();
  };

  private resetTouch(): void {
    if (this.touchPointer !== null) {
      this.callbacks.onVirtualAxis(0, 0);
    }
    this.touchPointer = null;
    this.touchStick.classList.add('is-hidden');
    this.setTouchKnob(0, 0);
  }

  private setTouchKnob(dx: number, dy: number): void {
    this.touchKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private readonly onWindowBlur = (): void => {
    this.resetTouch();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (this.screens.levelup.classList.contains('is-hidden')) return;
    const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
    if (index === -1) return;
    const offer = this.currentOffers[index];
    if (!offer || offer.disabled) return;
    event.preventDefault();
    this.callbacks.onChooseUpgrade(offer.def.id);
  };
}
