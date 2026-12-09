import { describe, expect, it } from 'vitest';
import { createVkSaveStorage } from '@/core/platform/VkSaveStorage';
import type { VkBridgeLike } from '@/core/platform/VkBridge';
import type { StorageLike } from '@/core/storage/StorageLike';

const SAVE_KEY = 'prozomboid.save.v2';
const KEY_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

class FakeBridge implements VkBridgeLike {
  readonly data = new Map<string, string>();
  failSet = false;
  /** Emulates VK cutting serialized values at 2236 characters. */
  truncateAt: number | null = null;

  async send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (method === 'VKWebAppStorageGet') {
      const keys = (params?.keys as string[] | undefined) ?? [];
      return {
        keys: keys.map((key) => ({ key, value: this.data.get(key) ?? '' })),
      } as T;
    }
    if (method === 'VKWebAppStorageSet') {
      if (this.failSet) throw new Error('storage down');
      const key = String(params?.key);
      if (!KEY_PATTERN.test(key)) throw new Error(`invalid key: ${key}`);
      let value = String(params?.value ?? '');
      if (this.truncateAt !== null) value = value.slice(0, this.truncateAt);
      this.data.set(key, value);
      return { result: true } as T;
    }
    return {} as T;
  }
}

class MemoryStorage implements StorageLike {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function hangingBridge(): VkBridgeLike {
  return { send: () => new Promise(() => {}) };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function seed(bridge: VkBridgeLike, value: string): Promise<void> {
  const storage = await createVkSaveStorage(bridge, { debounceMs: 0 });
  storage.setItem(SAVE_KEY, value);
  await sleep(10);
}

describe('createVkSaveStorage', () => {
  it('чанкует длинный сейв, пишет допустимые VK-ключи и собирает без потерь', async () => {
    const bridge = new FakeBridge();
    const long = JSON.stringify({ savedAt: 1, payload: 'x'.repeat(9000) });

    await seed(bridge, long);

    const keys = [...bridge.data.keys()];
    expect(keys.every((key) => KEY_PATTERN.test(key))).toBe(true);
    expect(keys.filter((key) => key.startsWith('pz_save_prozomboid_save_v2_'))).toHaveLength(5);

    const again = await createVkSaveStorage(bridge, { fallback: new MemoryStorage() });
    expect(again.getItem(SAVE_KEY)).toBe(long);
  });

  it('более свежий localStorage переезжает в VK и читается оттуда', async () => {
    const bridge = new FakeBridge();
    await seed(bridge, JSON.stringify({ savedAt: 100, gold: 1 }));
    const local = new MemoryStorage();
    const localValue = JSON.stringify({ savedAt: 200, gold: 2 });
    local.setItem(SAVE_KEY, localValue);

    const storage = await createVkSaveStorage(bridge, { fallback: local, debounceMs: 0 });

    expect(storage.getItem(SAVE_KEY)).toBe(localValue);
    await sleep(20);

    const reader = await createVkSaveStorage(bridge, { fallback: new MemoryStorage() });
    expect(reader.getItem(SAVE_KEY)).toBe(localValue);
  });

  it('более свежий VK перезаписывает локальную копию', async () => {
    const bridge = new FakeBridge();
    const remoteValue = JSON.stringify({ savedAt: 300, gold: 3 });
    await seed(bridge, remoteValue);
    const local = new MemoryStorage();
    local.setItem(SAVE_KEY, JSON.stringify({ savedAt: 100, gold: 1 }));

    const storage = await createVkSaveStorage(bridge, { fallback: local });

    expect(storage.getItem(SAVE_KEY)).toBe(remoteValue);
    expect(local.getItem(SAVE_KEY)).toBe(remoteValue);
  });

  it('переносит сейв, который есть только в localStorage, в VK', async () => {
    const bridge = new FakeBridge();
    const local = new MemoryStorage();
    const localValue = JSON.stringify({ savedAt: 500, gold: 7 });
    local.setItem(SAVE_KEY, localValue);

    const storage = await createVkSaveStorage(bridge, { fallback: local, debounceMs: 0 });
    expect(storage.getItem(SAVE_KEY)).toBe(localValue);
    await sleep(20);

    const reader = await createVkSaveStorage(bridge, { fallback: new MemoryStorage() });
    expect(reader.getItem(SAVE_KEY)).toBe(localValue);
  });

  it('отвергает обрезанный VK-сейв и остаётся на localStorage', async () => {
    const bridge = new FakeBridge();
    bridge.truncateAt = 1500;
    const broken = JSON.stringify({ savedAt: 10, payload: 'y'.repeat(5000) });
    await seed(bridge, broken);

    const good = JSON.stringify({ savedAt: 9, gold: 11 });
    const local = new MemoryStorage();
    local.setItem(SAVE_KEY, good);

    const storage = await createVkSaveStorage(bridge, { fallback: local });
    expect(storage.getItem(SAVE_KEY)).toBe(good);
  });

  it('таймаут загрузки отдаёт localStorage', async () => {
    const local = new MemoryStorage();
    const storage = await createVkSaveStorage(hangingBridge(), {
      timeoutMs: 10,
      fallback: local,
      debounceMs: 0,
    });

    storage.setItem('key', 'value');
    await sleep(5);

    expect(local.getItem('key')).toBe('value');
  });

  it('ошибка записи уходит в localStorage', async () => {
    const bridge = new FakeBridge();
    bridge.failSet = true;
    const local = new MemoryStorage();
    const storage = await createVkSaveStorage(bridge, { fallback: local, debounceMs: 0 });

    storage.setItem(SAVE_KEY, JSON.stringify({ savedAt: 5 }));
    await sleep(20);

    expect(local.getItem(SAVE_KEY)).toBe(JSON.stringify({ savedAt: 5 }));
  });

  it('склеивает серию записей в одну', async () => {
    const bridge = new FakeBridge();
    let sets = 0;
    const original = bridge.send.bind(bridge);
    bridge.send = (async (method: string, params?: Record<string, unknown>) => {
      if (method === 'VKWebAppStorageSet') sets += 1;
      return original(method, params);
    }) as VkBridgeLike['send'];

    const storage = await createVkSaveStorage(bridge, { debounceMs: 30 });

    storage.setItem(SAVE_KEY, 'a');
    storage.setItem(SAVE_KEY, 'b');
    storage.setItem(SAVE_KEY, 'c');
    await sleep(80);

    // One chunk plus the meta key: a single flush for three edits.
    expect(sets).toBe(2);
  });
});
