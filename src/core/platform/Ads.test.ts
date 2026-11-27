import { describe, expect, it } from 'vitest';
import { noopAds } from '@/core/platform/Ads';

describe('noopAds', () => {
  it('недоступна и не выдаёт награду', async () => {
    const ads = noopAds();
    expect(ads.available).toBe(false);
    await expect(ads.showRewarded()).resolves.toBe('error');
  });
});
