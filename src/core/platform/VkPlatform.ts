import type { StorageLike } from '@/core/storage/StorageLike';
import { noopAds } from './Ads';
import type { Locale, Platform } from './Platform';
import { noopPlatformServices } from './Social';
import { vkLocale, type VkBridgeLike, type VkLaunch } from './VkBridge';

/**
 * VK Games adapter. VK has no loading or gameplay API: readiness is announced
 * by VKWebAppInit in VkBridge, and pause/resume arrive as bridge events.
 */
export class VkPlatform implements Platform {
  readonly kind = 'vk' as const;
  readonly services = noopPlatformServices();
  readonly ads = noopAds();

  private readonly pauseListeners = new Set<() => void>();
  private readonly resumeListeners = new Set<() => void>();

  private constructor(
    readonly locale: Locale,
    readonly storage: StorageLike,
    bridge: VkBridgeLike,
  ) {
    bridge.subscribe?.((event) => {
      const type = event.detail?.type;
      if (type === 'VKWebAppViewHide') {
        for (const listener of this.pauseListeners) listener();
      } else if (type === 'VKWebAppViewRestore') {
        for (const listener of this.resumeListeners) listener();
      }
    });
  }

  static async create(
    bridge: VkBridgeLike,
    launch: VkLaunch,
    storage: StorageLike,
  ): Promise<VkPlatform> {
    return new VkPlatform(vkLocale(launch.language), storage, bridge);
  }

  ready(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}

  onPause(callback: () => void): () => void {
    this.pauseListeners.add(callback);
    return () => {
      this.pauseListeners.delete(callback);
    };
  }

  onResume(callback: () => void): () => void {
    this.resumeListeners.add(callback);
    return () => {
      this.resumeListeners.delete(callback);
    };
  }
}
