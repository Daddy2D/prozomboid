import type { PlatformAds } from './Ads';
import type { VkBridgeLike } from './VkBridge';

interface NativeAdsResult {
  result?: boolean;
}

/**
 * Rewarded ads through VK Bridge. VK forbids third-party ad code, so this is
 * the only path; the game grants a reward solely on result === true.
 */
export function createVkAds(bridge: VkBridgeLike): PlatformAds {
  return {
    available: true,
    async showRewarded() {
      try {
        const result = await bridge.send<NativeAdsResult>('VKWebAppShowNativeAds', {
          ad_format: 'reward',
        });
        return result?.result === true ? 'reward' : 'skipped';
      } catch {
        return 'error';
      }
    },
  };
}
