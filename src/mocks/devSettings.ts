import { z } from 'zod';
import { readJson, writeJson, type KeyValueStorage } from './storage';

/**
 * Knobs of the mock server, controlled from the DevPanel and persisted in storage,
 * so reviewers can reproduce loading, errors and conflicts on the deployed demo.
 */
export type Latency = 'none' | 'realistic' | 'slow';

export const LATENCY_RANGE_MS: Record<Latency, readonly [min: number, max: number]> = {
  none: [0, 0],
  realistic: [400, 800],
  slow: [2000, 3000],
};

const devSettingsSchema = z.object({
  latency: z.enum(['none', 'realistic', 'slow']).catch('realistic'),
  /** One-shot: the next create/update returns 409 (after "another user" takes the slot). */
  forceConflict: z.boolean().catch(false),
  /** 0…1: probability that a create/update is beaten by "another user". */
  conflictRate: z.number().min(0).max(1).catch(0),
  /** Every request returns 500. */
  serverError: z.boolean().catch(false),
});

export type DevSettings = z.infer<typeof devSettingsSchema>;

export const DEFAULT_DEV_SETTINGS: DevSettings = {
  latency: 'realistic',
  forceConflict: false,
  conflictRate: 0,
  serverError: false,
};

export interface DevSettingsStore {
  get(): DevSettings;
  update(patch: Partial<DevSettings>): void;
  reset(): void;
  /** For `useSyncExternalStore` in the DevPanel. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

const STORAGE_KEY = 'mrb:dev-settings:v1';

export function createDevSettingsStore(storage: KeyValueStorage): DevSettingsStore {
  let current: DevSettings =
    readJson(storage, STORAGE_KEY, (v) => devSettingsSchema.safeParse(v).data) ??
    DEFAULT_DEV_SETTINGS;
  const listeners = new Set<() => void>();

  const set = (next: DevSettings) => {
    current = next; // new object each time: a stable snapshot for useSyncExternalStore
    writeJson(storage, STORAGE_KEY, current);
    listeners.forEach((listener) => listener());
  };

  return {
    get: () => current,
    update: (patch) => set({ ...current, ...patch }),
    reset: () => set(DEFAULT_DEV_SETTINGS),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
