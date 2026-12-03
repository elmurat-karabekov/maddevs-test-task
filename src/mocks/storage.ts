/** Minimal subset of the Web Storage API, so the mock can run without `localStorage` (tests). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

/** `localStorage` when available and writable (it can throw in private modes), otherwise memory. */
export function getBrowserStorage(): KeyValueStorage {
  try {
    const storage = globalThis.localStorage;
    const probe = '__mrb_probe__';
    storage.setItem(probe, probe);
    storage.removeItem(probe);
    return storage;
  } catch {
    return createMemoryStorage();
  }
}

/** Reads JSON and lets `parse` validate it; corrupted or invalid data yields `undefined`. */
export function readJson<T>(
  storage: KeyValueStorage,
  key: string,
  parse: (value: unknown) => T | undefined
): T | undefined {
  try {
    const raw = storage.getItem(key);
    return raw === null ? undefined : parse(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

export function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage unavailable: keep working in memory.
  }
}
