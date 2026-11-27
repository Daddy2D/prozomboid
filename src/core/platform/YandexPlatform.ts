import { noopAds } from '@/core/platform/Ads';
import { noopPlatformServices } from '@/core/platform/Social';
import type { StorageLike } from '@/core/storage/StorageLike';
import {
  normalizeLocale,
  type Locale,
  type Platform,
} from './Platform';
import { WebPlatform } from './WebPlatform';
import { connectVkBridge, parseVkLaunch } from './VkBridge';
import { createVkSaveStorage } from './VkSaveStorage';
import { VkPlatform } from './VkPlatform';

interface YandexSdk {
  environment?: { i18n?: { lang?: string } };
  features?: {
    LoadingAPI?: { ready?: () => void };
    GameplayAPI?: { start?: () => void; stop?: () => void };
  };
  getStorage?: () => Promise<StorageLike>;
  on?: (event: string, callback: () => void) => void;
  off?: (event: string, callback: () => void) => void;
}

interface YaGamesGlobal {
  init(options?: { signed?: boolean }): Promise<YandexSdk>;
}

declare global {
  interface Window {
    YaGames?: YaGamesGlobal;
  }
}

const SDK_SOURCE = '/sdk.js';
const SDK_TIMEOUT_MS = 3500;

let sdkScriptPromise: Promise<void> | null = null;

/**
 * Yandex provides /sdk.js in the uploaded archive. Vite proxies it in dev,
 * and if it is unavailable (plain web build) the caller falls back to
 * WebPlatform.
 */
function loadSdkScript(): Promise<void> {
  if (window.YaGames) return Promise.resolve();
  if (sdkScriptPromise) return sdkScriptPromise;

  sdkScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_SOURCE;
    script.async = true;
    script.dataset.yandexSdk = 'true';

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Yandex SDK script timeout'));
    }, SDK_TIMEOUT_MS);

    const cleanup = (): void => {
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
    };

    script.onload = () => {
      cleanup();
      resolve();
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('Yandex SDK script failed to load'));
    };

    document.head.appendChild(script);
  });

  return sdkScriptPromise;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Yandex SDK init timeout'));
    }, ms);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class YandexPlatform implements Platform {
  readonly kind = 'yandex' as const;
  readonly services = noopPlatformServices();
  readonly ads = noopAds();
  private readySent = false;

  private constructor(
    private readonly sdk: YandexSdk,
    readonly locale: Locale,
    readonly storage: StorageLike,
  ) {}

  static async create(sdk: YandexSdk): Promise<YandexPlatform> {
    let storage: StorageLike = window.localStorage;
    try {
      if (sdk.getStorage) storage = await sdk.getStorage();
    } catch {
      // safeStorage unavailable: localStorage is still better than losing saves.
    }

    return new YandexPlatform(
      sdk,
      normalizeLocale(sdk.environment?.i18n?.lang),
      storage,
    );
  }

  ready(): void {
    if (this.readySent) return;
    this.readySent = true;
    this.sdk.features?.LoadingAPI?.ready?.();
  }

  gameplayStart(): void {
    this.sdk.features?.GameplayAPI?.start?.();
  }

  gameplayStop(): void {
    this.sdk.features?.GameplayAPI?.stop?.();
  }

  onPause(callback: () => void): () => void {
    this.sdk.on?.('game_api_pause', callback);
    return () => this.sdk.off?.('game_api_pause', callback);
  }

  onResume(callback: () => void): () => void {
    this.sdk.on?.('game_api_resume', callback);
    return () => this.sdk.off?.('game_api_resume', callback);
  }
}

/** Creates a VK platform when the game was launched inside VK, otherwise Yandex or web. */
export async function createPlatform(): Promise<Platform> {
  const launch = parseVkLaunch(window.location.search);
  if (launch) {
    const bridge = await connectVkBridge();
    if (bridge) {
      return VkPlatform.create(
        bridge,
        launch,
        await createVkSaveStorage(bridge, { fallback: window.localStorage }),
      );
    }
  }

  try {
    await loadSdkScript();
    if (!window.YaGames) throw new Error('YaGames is not defined');

    const sdk = await withTimeout(
      window.YaGames.init({ signed: false }),
      SDK_TIMEOUT_MS,
    );
    return await YandexPlatform.create(sdk);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.info('[platform] Yandex SDK unavailable, using web mode', error);
    }
    return new WebPlatform();
  }
}
