import type { StorageLike } from '@/core/storage/StorageLike';
import type { VkBridgeLike } from './VkBridge';

/** VK keys allow only letters, digits, underscore and hyphen. */
const META_KEY = 'pz_save_meta';
const CHUNK_PREFIX = 'pz_save';
/**
 * VK truncates serialized values at 2236 characters, so a chunk must stay well
 * below the formal 4096 cap: JSON text is heavy in quotes and backslashes.
 */
const CHUNK_SIZE = 2000;
const DEFAULT_TIMEOUT_MS = 3500;
const DEFAULT_DEBOUNCE_MS = 500;

export interface VkSaveStorageOptions {
  timeoutMs?: number;
  debounceMs?: number;
  fallback?: StorageLike;
}

interface MetaEntry {
  chunks: number;
  length: number;
}

type Meta = Record<string, MetaEntry>;

interface StorageGetResult {
  keys?: Array<{ key?: string; value?: string }>;
}

function safeKey(logicalKey: string): string {
  return logicalKey.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function chunkKey(logicalKey: string, index: number): string {
  return `${CHUNK_PREFIX}_${safeKey(logicalKey)}_${index}`;
}

function chunkValue(value: string): string[] {
  if (value === '') return [];
  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += CHUNK_SIZE) {
    chunks.push(value.slice(index, index + CHUNK_SIZE));
  }
  return chunks;
}

function parseSave(value: string | null | undefined): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function storedAt(value: string | null | undefined): number {
  const parsed = parseSave(value);
  if (!parsed) return 0;
  return typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)
    ? parsed.savedAt
    : 0;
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

interface Loaded {
  values: Map<string, string>;
  meta: Meta;
}

/** Reads chunks, verifies each save's length and drops torn or truncated ones. */
async function readAll(bridge: VkBridgeLike): Promise<Loaded> {
  const metaValues = await getValues(bridge, [META_KEY]);
  let meta: Meta = {};
  const rawMeta = parseSave(metaValues.get(META_KEY));
  if (rawMeta) {
    for (const [key, entry] of Object.entries(rawMeta)) {
      if (typeof entry !== 'object' || entry === null) continue;
      const record = entry as Record<string, unknown>;
      const chunks = Number(record.chunks);
      const length = Number(record.length);
      if (!Number.isFinite(chunks) || chunks <= 0) continue;
      if (!Number.isFinite(length) || length < 0) continue;
      meta[key] = { chunks: Math.floor(chunks), length: Math.floor(length) };
    }
  }

  const keys: string[] = [];
  for (const [logicalKey, entry] of Object.entries(meta)) {
    for (let index = 0; index < entry.chunks; index += 1) {
      keys.push(chunkKey(logicalKey, index));
    }
  }

  const values = keys.length > 0 ? await getValues(bridge, keys) : new Map<string, string>();
  const out = new Map<string, string>();
  for (const [logicalKey, entry] of Object.entries(meta)) {
    let assembled = '';
    for (let index = 0; index < entry.chunks; index += 1) {
      assembled += values.get(chunkKey(logicalKey, index)) ?? '';
    }
    // A short value means a truncated or half-written save: never load it.
    if (assembled.length !== entry.length) continue;
    out.set(logicalKey, assembled);
  }
  return { values: out, meta };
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
  const dirty = new Set<string>();
  let vkBroken = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const readFallback = (key: string): string | null => {
    if (!fallback) return null;
    try {
      return fallback.getItem(key);
    } catch {
      return null;
    }
  };

  const writeFallback = (key: string): void => {
    if (!fallback) return;
    try {
      const value = memory.get(key);
      if (value === undefined) fallback.removeItem(key);
      else fallback.setItem(key, value);
    } catch {
      // Private mode or quota: VK remains the primary channel.
    }
  };

  const adopt = (key: string, value: string): void => {
    memory.set(key, value);
  };

  /** Never let an unreadable remote value overwrite a readable local one. */
  const choose = (remote: string | null, local: string | null): string | null => {
    if (remote === null) return local;
    if (local === null) return remote;
    if (storedAt(local) > storedAt(remote)) return local;
    if (!parseSave(remote) && parseSave(local)) return local;
    return remote;
  };

  const sendBatch = async (batch: string[]): Promise<void> => {
    const meta: Meta = {};
    for (const [key, value] of memory) {
      meta[key] = { chunks: chunkValue(value).length, length: value.length };
    }
    for (const key of batch) {
      const chunks = chunkValue(memory.get(key) ?? '');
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
      await sendBatch(batch);
      for (const key of batch) writeFallback(key);
    } catch {
      try {
        await sendBatch(batch);
        for (const key of batch) writeFallback(key);
        return;
      } catch {
        vkBroken = true;
        for (const key of batch) writeFallback(key);
      }
    }
  };

  const schedule = (): void => {
    if (vkBroken) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      void flush();
    }, debounceMs);
  };

  let loaded: Loaded | null = null;
  try {
    loaded = await withTimeout(readAll(bridge), timeoutMs);
  } catch {
    try {
      loaded = await withTimeout(readAll(bridge), timeoutMs);
    } catch {
      loaded = null;
    }
  }

  if (!loaded) {
    // Without a successful read we cannot tell which copy is newer, and writing
    // blind could clobber a newer cloud save. Stay local for this session.
    vkBroken = true;
  } else {
    for (const [key, remote] of loaded.values) {
      const local = readFallback(key);
      const chosen = choose(remote, local);
      if (chosen === null) continue;
      adopt(key, chosen);
      if (chosen === local) dirty.add(key);
      else if (local !== chosen) writeFallback(key);
    }
    if (dirty.size > 0) schedule();
  }

  return {
    getItem(key: string): string | null {
      const cached = memory.get(key) ?? null;
      const local = readFallback(key);
      if (local === null) return cached;
      const chosen = choose(cached, local);
      if (chosen === local && chosen !== cached) {
        // A local-only or fresher copy migrates up to VK on the next flush.
        adopt(key, local);
        dirty.add(key);
        if (vkBroken) writeFallback(key);
        else schedule();
      }
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      adopt(key, value);
      dirty.add(key);
      if (vkBroken) writeFallback(key);
      else schedule();
    },
    removeItem(key: string): void {
      memory.delete(key);
      dirty.add(key);
      if (vkBroken) writeFallback(key);
      else schedule();
    },
  };
}
