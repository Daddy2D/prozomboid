import { describe, expect, it, vi } from 'vitest';
import {
  connectVkBridge,
  parseVkLaunch,
  vkLocale,
  type VkBridgeLike,
} from '@/core/platform/VkBridge';

describe('parseVkLaunch', () => {
  it('читает параметры запуска', () => {
    expect(
      parseVkLaunch('?vk_app_id=520000&vk_platform=desktop_web&vk_language=en'),
    ).toEqual({ appId: 520000, platform: 'desktop_web', language: 'en' });
  });

  it('без числового vk_app_id возвращает null', () => {
    expect(parseVkLaunch('?foo=1')).toBeNull();
    expect(parseVkLaunch('?vk_app_id=abc')).toBeNull();
    expect(parseVkLaunch('')).toBeNull();
  });
});

describe('vkLocale', () => {
  it.each([
    ['ru', 'ru'],
    ['uk', 'ru'],
    ['ua', 'ru'],
    ['be', 'ru'],
    ['kz', 'ru'],
    ['en', 'en'],
    ['pt', 'en'],
    ['es', 'en'],
    ['', 'ru'],
  ] as const)('%s → %s', (input, expected) => {
    expect(vkLocale(input)).toBe(expected);
  });
});

describe('connectVkBridge', () => {
  it('возвращает бридж и отправляет VKWebAppInit', async () => {
    const send = vi.fn(async () => ({}));
    const fake: VkBridgeLike = { send: send as unknown as VkBridgeLike['send'] };

    const bridge = await connectVkBridge({ load: async () => ({ default: fake }) });

    expect(bridge).toBe(fake);
    expect(send).toHaveBeenCalledWith('VKWebAppInit', {});
  });

  it('ошибка загрузки модуля даёт null', async () => {
    await expect(
      connectVkBridge({
        load: async () => {
          throw new Error('no bridge');
        },
      }),
    ).resolves.toBeNull();
  });

  it('зависшая загрузка упирается в таймаут', async () => {
    await expect(
      connectVkBridge({ timeoutMs: 10, load: () => new Promise(() => {}) }),
    ).resolves.toBeNull();
  });
});
