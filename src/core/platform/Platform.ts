import type { PlatformAds } from '@/core/platform/Ads';
import type { PlatformServices } from '@/core/platform/Social';
import type { StorageLike } from '@/core/storage/StorageLike';

export type Locale = 'ru' | 'en' | 'tr';

export type PlatformKind = 'vk' | 'yandex' | 'web';

/**
 * Platform boundary. Gameplay and UI only see this interface, so the same
 * build runs both on Yandex Games and as a plain web game in development.
 */
export interface Platform {
  readonly kind: PlatformKind;
  readonly locale: Locale;
  readonly storage: StorageLike;
  /** Optional native achievements, leaderboards and cloud saves. */
  readonly services: PlatformServices;
  /** Optional rewarded ads. */
  readonly ads: PlatformAds;
  /** LoadingAPI.ready(): all resources loaded, menu is interactive. */
  ready(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  onPause(callback: () => void): () => void;
  onResume(callback: () => void): () => void;
}

export function normalizeLocale(value: string | undefined): Locale {
  const code = (value ?? '').toLowerCase().split(/[-_]/)[0];
  if (code === 'ru' || code === 'en' || code === 'tr') return code;
  return 'ru';
}

export function browserLocale(): Locale {
  if (typeof navigator === 'undefined') return 'ru';
  return normalizeLocale(navigator.language);
}
