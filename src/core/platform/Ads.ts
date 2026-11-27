/**
 * Platform advertising. Only rewarded ads are used today; interstitial and
 * banners arrive later without changing this surface.
 */
export type RewardedResult = 'reward' | 'skipped' | 'error';

export interface PlatformAds {
  /** True only on platforms that actually serve ads (VK today). */
  readonly available: boolean;
  showRewarded(): Promise<RewardedResult>;
}

/** Plain web, itch and Yandex (for now): no ads, buttons stay hidden. */
export function noopAds(): PlatformAds {
  return {
    available: false,
    showRewarded: async () => 'error',
  };
}
