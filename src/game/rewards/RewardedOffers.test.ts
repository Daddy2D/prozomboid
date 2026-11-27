import { describe, expect, it, vi } from 'vitest';
import { noopAds, type PlatformAds } from '@/core/platform/Ads';
import {
  CHEVRON_CAP,
  RewardedOffers,
  type AdLimits,
} from '@/game/rewards/RewardedOffers';

const base: AdLimits = {
  earnedGold: 100,
  goldDoubled: false,
  rerollUsed: false,
  adReviveUsed: false,
  secondWindReady: false,
  chevrons: 0,
  lastChevronDate: '',
};

function limits(patch: Partial<AdLimits> = {}): AdLimits {
  return { ...base, ...patch };
}

function adsWith(result: 'reward' | 'skipped' | 'error'): PlatformAds {
  return { available: true, showRewarded: async () => result };
}

describe('RewardedOffers.canOffer', () => {
  it('без площадки офферов нет', () => {
    expect(new RewardedOffers(noopAds()).canOffer('reroll', limits(), '2026-11-24')).toBe(
      false,
    );
  });

  it('двойное золото нужно заслужить', () => {
    const offers = new RewardedOffers(adsWith('reward'));
    expect(offers.canOffer('doubleGold', limits({ earnedGold: 0 }), '2026-11-24')).toBe(false);
    expect(offers.canOffer('doubleGold', limits({ goldDoubled: true }), '2026-11-24')).toBe(
      false,
    );
    expect(offers.canOffer('doubleGold', limits(), '2026-11-24')).toBe(true);
  });

  it('шеврон упирается в потолок и дневной лимит', () => {
    const offers = new RewardedOffers(adsWith('reward'));
    expect(offers.canOffer('chevron', limits({ chevrons: CHEVRON_CAP }), '2026-11-24')).toBe(
      false,
    );
    expect(
      offers.canOffer('chevron', limits({ lastChevronDate: '2026-11-24' }), '2026-11-24'),
    ).toBe(false);
    expect(offers.canOffer('chevron', limits(), '2026-11-24')).toBe(true);
  });

  it('воскрешение ждёт Second Wind', () => {
    const offers = new RewardedOffers(adsWith('reward'));
    expect(offers.canOffer('revive', limits({ secondWindReady: true }), '2026-11-24')).toBe(
      false,
    );
    expect(offers.canOffer('revive', limits({ adReviveUsed: true }), '2026-11-24')).toBe(false);
    expect(offers.canOffer('revive', limits(), '2026-11-24')).toBe(true);
  });
});

describe('RewardedOffers.claim', () => {
  it('второй клик до завершения первого награду не выдаёт', async () => {
    const offers = new RewardedOffers(adsWith('reward'));
    const first = offers.claim('doubleGold');
    await expect(offers.claim('doubleGold')).resolves.toBe(false);
    await expect(first).resolves.toBe(true);
  });

  it('skipped и error награды не дают', async () => {
    await expect(new RewardedOffers(adsWith('skipped')).claim('reroll')).resolves.toBe(false);
    await expect(new RewardedOffers(adsWith('error')).claim('reroll')).resolves.toBe(false);
  });
});

describe('RewardedOffers.claim on web', () => {
  it('не вызывает рекламу без площадки', async () => {
    const spy = vi.fn(async () => 'reward' as const);
    const offers = new RewardedOffers({ available: false, showRewarded: spy });
    await expect(offers.claim('revive')).resolves.toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
