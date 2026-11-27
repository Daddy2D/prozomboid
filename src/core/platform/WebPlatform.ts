import { noopAds } from '@/core/platform/Ads';
import { noopPlatformServices } from '@/core/platform/Social';
import type { StorageLike } from '@/core/storage/StorageLike';
import {
  browserLocale,
  type Locale,
  type Platform,
} from './Platform';

/** Plain browser fallback used by local dev and non-Yandex hosting. */
export class WebPlatform implements Platform {
  readonly kind = 'web' as const;
  readonly locale: Locale = browserLocale();
  readonly storage: StorageLike = window.localStorage;
  readonly services = noopPlatformServices();
  readonly ads = noopAds();

  private readonly pauseListeners = new Set<() => void>();
  private readonly resumeListeners = new Set<() => void>();
  private readonly onVisibility = (): void => {
    if (document.hidden) {
      for (const listener of this.pauseListeners) listener();
    } else {
      for (const listener of this.resumeListeners) listener();
    }
  };

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
  }

  ready(): void {
    // No platform loader outside Yandex Games.
  }

  gameplayStart(): void {}
  gameplayStop(): void {}

  onPause(callback: () => void): () => void {
    this.pauseListeners.add(callback);
    return () => this.pauseListeners.delete(callback);
  }

  onResume(callback: () => void): () => void {
    this.resumeListeners.add(callback);
    return () => this.resumeListeners.delete(callback);
  }

  private readonly onBlur = (): void => {
    for (const listener of this.pauseListeners) listener();
  };

  private readonly onFocus = (): void => {
    for (const listener of this.resumeListeners) listener();
  };
}
