import type { PlatformAds } from '@/core/platform/Ads';

export type AdOffer = 'doubleGold' | 'reroll' | 'chevron' | 'revive';

/** Matches SaveStore.addChevron's ceiling. */
export const CHEVRON_CAP = 6;

export interface AdLimits {
  /** Gold earned by the finished run; 0 in light mode. */
  earnedGold: number;
  goldDoubled: boolean;
  rerollUsed: boolean;
  adReviveUsed: boolean;
  /** Second Wind is still available, so the ad revive is not offered yet. */
  secondWindReady: boolean;
  chevrons: number;
  /** ISO date of the last rewarded chevron. */
  lastChevronDate: string;
}

/**
 * Pure availability rules plus a single-flight guard: the game must not grant
 * two rewards for two quick taps, and never on skipped or failed ads.
 */
export class RewardedOffers {
  private pending = false;

  constructor(private readonly ads: PlatformAds) {}

  canOffer(offer: AdOffer, limits: AdLimits, today: string): boolean {
    if (!this.ads.available) return false;
    switch (offer) {
      case 'doubleGold':
        return limits.earnedGold > 0 && !limits.goldDoubled;
      case 'reroll':
        return !limits.rerollUsed;
      case 'chevron':
        return limits.chevrons < CHEVRON_CAP && limits.lastChevronDate !== today;
      case 'revive':
        return !limits.adReviveUsed && !limits.secondWindReady;
    }
  }

  async claim(offer: AdOffer): Promise<boolean> {
    void offer;
    if (!this.ads.available || this.pending) return false;
    this.pending = true;
    try {
      return (await this.ads.showRewarded()) === 'reward';
    } finally {
      this.pending = false;
    }
  }
}
