import type { Language } from '@/core/settings';

/**
 * The platform locale only seeds the very first launch. A saved choice always
 * wins, including English chosen by a Russian-speaking player.
 */
export function initialLanguage(
  hasSave: boolean,
  saved: Language,
  platform: Language,
): Language {
  return hasSave ? saved : platform;
}
