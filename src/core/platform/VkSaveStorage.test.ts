import { describe, expect, it, vi } from 'vitest';
import { createVkSaveStorage } from '@/core/platform/VkSaveStorage';
import type { VkBridgeLike } from '@/core/platform/VkBridge';
import type { StorageLike } from '@/core/storage/StorageLike';

const SAVE_KEY = 'prozomboid.save.v2';

class FakeBridge implements VkBridgeLike {
  readonly data = new Map<string, string>();
  failSet = false;

  async send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (method === 'VKWebAppStorageGet') {
      const keys = (params?.keys as string[] | undefined) ?? [];
      return {
        keys: keys.map((key) => ({ key, value: this.data.get(key) ?? '' })),
      } as T;
    }
    if (method === 'VKWebAppStorageSet') {
      if (this.failSet) throw new Error('storage down');
      this.data.set(String(params?.key), String(params?.value ?? ''));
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

async function seed(bridge: VkBridgeLike, value: string): Promise<void> {
  const storage = await createVkSaveStorage(bridge, { debounceMs: 0 });
  storage.setItem(SAVE_KEY, value);
  await new Promise((resolve) => setTimeout(resolve, 5));
}

describe('createVkSaveStorage', () => {
  it('чанкует длинный сейв и собирает его без потерь', async () => {
    const bridge = new FakeBridge();
    const long = JSON.stringify({ savedAt: 1, payload: 'x'.repeat(9000) });

    await seed(bridge, long);

    const chunks = [...bridge.data.keys()].filter((key) => key.startsWith('pz.save.'));
    expect(chunks.length).toBeGreaterThan(2);

    const again = await createVkSaveStorage(bridge, { fallback: new MemoryStorage() });
    expect(again.getItem(SAVE_KEY)).toBe(long);
  });

  it('выигрывает более свежий savedAt и зеркалится в VK', async () => {
    const bridge = new FakeBridge();
    await seed(bridge, JSON.stringify({ savedAt: 100, gold: 1 }));
    const local = new MemoryStorage();
    local.setItem(SAVE_KEY, JSON.stringify({ savedAt: 200, gold: 2 }));

    const storage = await createVkSaveStorage(bridge, { fallback: local });

    expect(JSON.parse(storage.getItem(SAVE_KEY) ?? '{}').gold).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(local.getItem(SAVE_KEY)).not.toBeNull();
    expect([...bridge.data.keys()].some((key) => key.startsWith('pz.save.'))).toBe(true);
  });

  it('таймаут загрузки отдаёт localStorage', async () => {
    const local = new MemoryStorage();
    const storage = await createVkSaveStorage(hangingBridge(), {
      timeoutMs: 20,
      fallback: local,
      debounceMs: 0,
    });

    storage.setItem('key', 'value');
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(local.getItem('key')).toBe('value');
  });

  it('ошибка записи уходит в localStorage', async () => {
    const bridge = new FakeBridge();
    bridge.failSet = true;
    const local = new MemoryStorage();
    const storage = await createVkSaveStorage(bridge, { fallback: local, debounceMs: 0 });

    storage.setItem(SAVE_KEY, JSON.stringify({ savedAt: 5 }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(local.getItem(SAVE_KEY)).toBe(JSON.stringify({ savedAt: 5 }));
  });

  it('склеивает серию записей в одну', async () => {
    const bridge = new FakeBridge();
    const spy = vi.spyOn(bridge, 'send');
    const storage = await createVkSaveStorage(bridge, { debounceMs: 30 });

    storage.setItem(SAVE_KEY, 'a');
    storage.setItem(SAVE_KEY, 'b');
    storage.setItem(SAVE_KEY, 'c');
    await new Promise((resolve) => setTimeout(resolve, 60));

    const sets = spy.mock.calls.filter(([method]) => method === 'VKWebAppStorageSet');
    expect(sets).toHaveLength(2);
  });
});
