/** Audio sources: composed .ogg files, or the built-in Web Audio bed. */
export type AudioAssetMode = 'files' | 'procedural';

/**
 * VK static hosting forbids media files, so the VK build sets
 * VITE_AUDIO_MODE=procedural (.env.vk) and the game runs without .ogg.
 */
export function audioAssetMode(
  env: Record<string, string | undefined>,
): AudioAssetMode {
  return env.VITE_AUDIO_MODE === 'procedural' ? 'procedural' : 'files';
}
