import { describe, expect, it, vi } from 'vitest';
import { createVkAds } from '@/core/platform/VkAds';
import type { VkBridgeLike } from '@/core/platform/VkBridge';

function bridgeWith(result: unknown): VkBridgeLike {
  const send = vi.fn(async () => result);
  return { send: send as unknown as VkBridgeLike['send'] };
}

describe('createVkAds', () => {
  it('включает рекламу и отдаёт награду только при успешном показе', async () => {
    const ads = createVkAds(bridgeWith({ result: true }));
    expect(ads.available).toBe(true);
    await expect(ads.showRewarded()).resolves.toBe('reward');
  });

  it('без фила возвращает skipped', async () => {
    await expect(createVkAds(bridgeWith({ result: false })).showRewarded()).resolves.toBe(
      'skipped',
    );
  });

  it('ошибку бриджа превращает в error', async () => {
    const failing: VkBridgeLike = {
      send: (async () => {
        throw new Error('no ads');
      }) as unknown as VkBridgeLike['send'],
    };
    await expect(createVkAds(failing).showRewarded()).resolves.toBe('error');
  });
});
