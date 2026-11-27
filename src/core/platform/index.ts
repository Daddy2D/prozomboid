export {
  browserLocale,
  normalizeLocale,
  type Locale,
  type Platform,
  type PlatformKind,
} from './Platform';
export { noopAds, type PlatformAds, type RewardedResult } from './Ads';
export { WebPlatform } from './WebPlatform';
export {
  connectVkBridge,
  parseVkLaunch,
  vkLocale,
  type VkBridgeLike,
  type VkLaunch,
} from './VkBridge';
export { VkPlatform } from './VkPlatform';
export { createPlatform, YandexPlatform } from './YandexPlatform';
