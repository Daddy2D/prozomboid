import type { StorageLike } from '@/core/storage/StorageLike';
import type { VkBridgeLike } from './VkBridge';

const META_KEY = 'pz.save.meta';
const CHUNK_PREFIX = 'pz.save';
const CHUNK_SIZE = 3900;
const DEFAULT_TIMEOUT_MS = 3500;
const DEFAULT_DEBOUNCE_MS = 500;

export interface VkSaveStorageOptions {
  timeoutMs?: number;
  debounceMs?: number;
  fallback?: StorageLike;
}

interface StorageGetResult {
  keys?: Array<{ key?: string; value?: string }>;
}

/** VK keys allow only letters, digits, underscore and hyphen. */
function chunkKey(logicalKey: string, index: number): string {
  const safe = logicalKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${CHUNK_PREFIX}.${safe}.${index}`;
}

function chunkValue(value: string): string[] {
  if (value === '') return [];
  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += CHUNK_SIZE) {
    chunks.push(value.slice(index, index + CHUNK_SIZE));
  }
  return chunks;
}

function storedAt(value: string | null | undefined): number {
  if (!value) return 0;
  try {
    const parsed = JSON.parse(value) as { savedAt?: unknown };
    return typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)
      ? parsed.savedAt
      : 0;
  } catch {
    return 0;
  }
}

async function getValues(
  bridge: VkBridgeLike,
  keys: string[],
): Promise<Map<string, string>> {
  const result = await bridge.send<StorageGetResult>('VKWebAppStorageGet', { keys });
  const out = new Map<string, string>();
  for (const entry of result.keys ?? []) {
    if (entry.key) out.set(entry.key, entry.value ?? '');
  }
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('VK storage timeout')), ms);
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

async function readAll(bridge: VkBridgeLike): Promise<Map<string, string>> {
  const metaValues = await getValues(bridge, [META_KEY]);
  let meta: Record<string, number> = {};
  try {
    meta = JSON.parse(metaValues.get(META_KEY) ?? '{}') as Record<string, number>;
  } catch {
    meta = {};
  }

  const keys: string[] = [];
  for (const [logicalKey, count] of Object.entries(meta)) {
    if (!Number.isFinite(count) || count <= 0) continue;
    for (let index = 0; index < count; index += 1) {
      keys.push(chunkKey(logicalKey, index));
    }
  }

  const values = keys.length > 0 ? await getValues(bridge, keys) : new Map<string, string>();
  const out = new Map<string, string>();
  for (const [logicalKey, count] of Object.entries(meta)) {
    let assembled = '';
    for (let index = 0; index < count; index += 1) {
      assembled += values.get(chunkKey(logicalKey, index)) ?? '';
    }
    if (assembled) out.set(logicalKey, assembled);
  }
  return out;
}

/**
 * StorageLike facade over VK Storage: synchronous reads from memory, debounced
 * chunked writes, localStorage as the fallback when VK is slow or broken.
 * The freshest copy wins on boot, so a failed write never loses progress.
 */
export async function createVkSaveStorage(
  bridge: VkBridgeLike,
  options: VkSaveStorageOptions = {},
): Promise<StorageLike> {
  const fallback = options.fallback;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

  const memory = new Map<string, string>();
  const chunksByKey = new Map<string, string[]>();
  const dirty = new Set<string>();
  let vkBroken = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const writeFallback = (key: string): void => {
    if (!fallback) return;
    const value = memory.get(key);
    if (value === undefined) fallback.removeItem(key);
    else fallback.setItem(key, value);
  };

  const flush = async (): Promise<void> => {
    timer = null;
    if (dirty.size === 0) return;
    const batch = [...dirty];
    dirty.clear();

    if (vkBroken) {
      for (const key of batch) writeFallback(key);
      return;
    }

    try {
      const meta: Record<string, number> = {};
      for (const [logicalKey, chunks] of chunksByKey) {
        meta[logicalKey] = chunks.length;
      }
      for (const key of batch) {
        const chunks = chunksByKey.get(key) ?? [];
        for (let index = 0; index < chunks.length; index += 1) {
          await bridge.send('VKWebAppStorageSet', {
            key: chunkKey(key, index),
            value: chunks[index],
          });
        }
      }
      // Meta goes last: a half-written save is never picked up.
      await bridge.send('VKWebAppStorageSet', {
        key: META_KEY,
        value: JSON.stringify(meta),
      });
      for (const key of batch) writeFallback(key);
    } catch {
      vkBroken = true;
      for (const key of batch) writeFallback(key);
    }
  };

  const schedule = (): void => {
    if (vkBroken) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      void flush();
    }, debounceMs);
  };

  let vkValues: Map<string, string> | null = null;
  try {
    vkValues = await withTimeout(readAll(bridge), timeoutMs);
  } catch {
    vkValues = null;
  }

  if (!vkValues) {
    vkBroken = true;
  } else {
    const keys = new Set<string>(vkValues.keys());
    for (const key of keys) {
      const remote = vkValues.get(key) ?? null;
      const local = fallback?.getItem(key) ?? null;
      const takeLocal = local !== null && storedAt(local) > storedAt(remote);
      const chosen = takeLocal ? local : remote;
      if (chosen === null) continue;
      memory.set(key, chosen);
      chunksByKey.set(key, chunkValue(chosen));
      if (takeLocal) {
        dirty.add(key);
      } else if (fallback && local !== chosen) {
        fallback.setItem(key, chosen);
      }
    }
    if (dirty.size > 0) schedule();
  }

  return {
    getItem(key: string): string | null {
      if (!memory.has(key) && vkBroken && fallback) {
        const value = fallback.getItem(key);
        if (value !== null) {
          memory.set(key, value);
          chunksByKey.set(key, chunkValue(value));
        }
      }
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      memory.set(key, value);
      chunksByKey.set(key, chunkValue(value));
      dirty.add(key);
      if (vkBroken) writeFallback(key);
      else schedule();
    },
    removeItem(key: string): void {
      memory.delete(key);
      chunksByKey.delete(key);
      dirty.add(key);
      if (vkBroken) writeFallback(key);
      else schedule();
    },
  };
}
