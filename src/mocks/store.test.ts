import { describe, expect, it } from 'vitest';
import type { Booking } from '../domain/booking';
import { createDevSettingsStore, DEFAULT_DEV_SETTINGS } from './devSettings';
import { createSeed } from './seed';
import { createMemoryStorage } from './storage';
import { createBookingStore } from './store';

const seed = (): Booking[] => [{ id: 's1', date: '2026-12-04', start: '10:00', end: '11:00' }];

describe('createBookingStore', () => {
  it('seeds on the first run and persists writes across instances', () => {
    const storage = createMemoryStorage();
    const first = createBookingStore({ storage, seed, createId: () => 'n1' });
    first.insert({ date: '2026-12-04', start: '09:00', end: '09:30' });

    const second = createBookingStore({ storage, seed: () => [] });
    expect(second.list('2026-12-04').map((b) => b.id)).toEqual(['n1', 's1']);
  });

  it("instances sharing storage see each other's writes (several tabs = one server)", () => {
    const storage = createMemoryStorage();
    const tabA = createBookingStore({ storage, seed, createId: () => 'from-a' });
    const tabB = createBookingStore({ storage, seed, createId: () => 'from-b' });

    tabA.insert({ date: '2026-12-04', start: '12:00', end: '13:00' });
    expect(tabB.get('from-a')).toBeDefined();

    tabB.insert({ date: '2026-12-04', start: '14:00', end: '15:00' });
    expect(tabA.list('2026-12-04').map((b) => b.id)).toEqual(['s1', 'from-a', 'from-b']);
  });

  it('re-seeds when stored data is corrupted', () => {
    const storage = createMemoryStorage();
    storage.setItem('mrb:bookings:v1', '{not json');
    expect(createBookingStore({ storage, seed }).get('s1')).toBeDefined();

    storage.setItem('mrb:bookings:v1', JSON.stringify([{ id: 'x', date: 'bad' }]));
    expect(createBookingStore({ storage, seed }).get('s1')).toBeDefined();
  });

  it('reset() restores the seed', () => {
    const store = createBookingStore({ storage: createMemoryStorage(), seed });
    store.remove('s1');
    store.reset();
    expect(store.get('s1')).toBeDefined();
  });

  it('does not store an empty title', () => {
    const store = createBookingStore({ storage: createMemoryStorage(), seed: () => [] });
    expect(
      store.insert({ date: '2026-12-04', start: '09:00', end: '09:30', title: '' })
    ).not.toHaveProperty('title');
  });
});

describe('createSeed', () => {
  it('creates bookings for today and tomorrow, crossing month boundaries', () => {
    const dates = new Set(createSeed('2026-12-31').map((b) => b.date));
    expect(dates).toEqual(new Set(['2026-12-31', '2027-01-01']));
  });
});

describe('createDevSettingsStore', () => {
  it('persists, notifies and resets', () => {
    const storage = createMemoryStorage();
    const settings = createDevSettingsStore(storage);
    let calls = 0;
    const unsubscribe = settings.subscribe(() => calls++);

    settings.update({ conflictRate: 0.2 });
    expect(createDevSettingsStore(storage).get().conflictRate).toBe(0.2);
    expect(calls).toBe(1);

    settings.reset();
    expect(settings.get()).toEqual(DEFAULT_DEV_SETTINGS);
    unsubscribe();
    settings.update({ serverError: true });
    expect(calls).toBe(2);
  });

  it('falls back to defaults field by field for invalid stored values', () => {
    const storage = createMemoryStorage();
    storage.setItem('mrb:dev-settings:v1', JSON.stringify({ latency: 'warp', serverError: true }));
    expect(createDevSettingsStore(storage).get()).toEqual({
      ...DEFAULT_DEV_SETTINGS,
      serverError: true,
    });
  });
});
