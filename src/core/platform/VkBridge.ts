import type { Locale } from './Platform';

/** Minimal surface of the official bridge used by the game. */
export interface VkBridgeLike {
  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
  subscribe?(handler: (event: { detail?: { type?: string } }) => void): () => void;
}

export interface VkLaunch {
  appId: number;
  platform: string;
  language: string;
}

interface VkBridgeModule {
  default: VkBridgeLike;
}

const DEFAULT_TIMEOUT_MS = 3500;

const LOCALE_MAP: Readonly<Record<string, Locale>> = {
  ru: 'ru',
  uk: 'ru',
  ua: 'ru',
  be: 'ru',
  kz: 'ru',
  en: 'en',
};

/** VK sends its own language code; map it onto the game's three locales. */
export function vkLocale(language: string): Locale {
  const code = language.toLowerCase();
  if (code === '') return 'ru';
  return LOCALE_MAP[code] ?? 'en';
}

/** VK passes launch data in the URL; without vk_app_id we are on plain web. */
export function parseVkLaunch(search: string): VkLaunch | null {
  const params = new URLSearchParams(search);
  const rawAppId = params.get('vk_app_id');
  if (!rawAppId) return null;

  const appId = Number(rawAppId);
  if (!Number.isFinite(appId) || appId <= 0) return null;

  return {
    appId,
    platform: params.get('vk_platform') ?? '',
    language: params.get('vk_language') ?? '',
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('VK Bridge timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Loads VK Bridge and announces the game within 30 seconds, as the platform
 * demands. Any failure (no iframe, old client, blocked CDN) returns null and
 * the caller keeps the plain web platform.
 */
export async function connectVkBridge(
  options: { timeoutMs?: number; load?: () => Promise<VkBridgeModule> } = {},
): Promise<VkBridgeLike | null> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const load =
    options.load ??
    (() => import('@vkontakte/vk-bridge') as unknown as Promise<VkBridgeModule>);

  try {
    const bridge = await withTimeout(load().then((module) => module.default), timeoutMs);
    await withTimeout(bridge.send('VKWebAppInit', {}), timeoutMs);
    return bridge;
  } catch {
    return null;
  }
}
