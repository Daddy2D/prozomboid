export type Language = 'ru' | 'en' | 'tr';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameSettings {
  /** Music bus volume, 0..1. */
  music: number;
  /** SFX bus volume, 0..1. */
  sfx: number;
  screenShake: boolean;
  damageNumbers: boolean;
  /** 0..1 multiplier for cosmetic particles. */
  particleDensity: number;
  /** Reduce hit/storm flashes for photosensitivity. */
  flashReduction: boolean;
  /** UI zoom, 0.85..1.2. */
  uiScale: number;
  /** Blue/orange markers instead of red/green. */
  colorblind: boolean;
  /** Rendering budget preset. */
  quality: GraphicsQuality;
  language: Language;
}

export const DEFAULT_SETTINGS: GameSettings = {
  music: 0.7,
  sfx: 0.8,
  screenShake: true,
  damageNumbers: true,
  particleDensity: 1,
  flashReduction: false,
  uiScale: 1,
  colorblind: false,
  quality: 'high',
  language: 'ru',
};

export const LANGUAGES: readonly { id: Language; label: string }[] = [
  { id: 'ru', label: 'Русский' },
  { id: 'en', label: 'English' },
  { id: 'tr', label: 'Türkçe' },
];

export const QUALITY_LEVELS: readonly GraphicsQuality[] = [
  'low',
  'medium',
  'high',
];

const LANGUAGE_IDS = new Set<string>(LANGUAGES.map((language) => language.id));
const QUALITY_IDS = new Set<string>(QUALITY_LEVELS);

function volume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function normalizeSettings(value: unknown): GameSettings {
  const source =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};

  return {
    music: volume(source.music, DEFAULT_SETTINGS.music),
    sfx: volume(source.sfx, DEFAULT_SETTINGS.sfx),
    screenShake:
      typeof source.screenShake === 'boolean'
        ? source.screenShake
        : DEFAULT_SETTINGS.screenShake,
    damageNumbers:
      typeof source.damageNumbers === 'boolean'
        ? source.damageNumbers
        : DEFAULT_SETTINGS.damageNumbers,
    particleDensity: volume(
      source.particleDensity,
      DEFAULT_SETTINGS.particleDensity,
    ),
    flashReduction:
      typeof source.flashReduction === 'boolean'
        ? source.flashReduction
        : DEFAULT_SETTINGS.flashReduction,
    uiScale:
      typeof source.uiScale === 'number' && Number.isFinite(source.uiScale)
        ? Math.max(0.85, Math.min(1.2, source.uiScale))
        : DEFAULT_SETTINGS.uiScale,
    colorblind:
      typeof source.colorblind === 'boolean'
        ? source.colorblind
        : DEFAULT_SETTINGS.colorblind,
    quality:
      typeof source.quality === 'string' && QUALITY_IDS.has(source.quality)
        ? (source.quality as GraphicsQuality)
        : DEFAULT_SETTINGS.quality,
    language:
      typeof source.language === 'string' && LANGUAGE_IDS.has(source.language)
        ? (source.language as Language)
        : DEFAULT_SETTINGS.language,
  };
}
