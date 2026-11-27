import { promises as fs } from 'node:fs';
import path from 'node:path';

/** VK hosting forbids media files, so the VK build ships without them. */
const DIST = path.resolve('dist');
const AUDIO_DIR = path.join(DIST, 'sound_for_game');

try {
  const entries = await fs.readdir(AUDIO_DIR);
  await fs.rm(AUDIO_DIR, { recursive: true, force: true });
  console.log(`VK build: удалено ${entries.length} медиафайлов из dist/sound_for_game`);
} catch {
  console.log('VK build: sound_for_game нет, удалять нечего');
}
