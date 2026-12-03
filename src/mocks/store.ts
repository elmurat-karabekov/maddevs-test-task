import { z } from 'zod';
import { bookingSchema, toMinutes, type Booking, type DateString } from '../domain/booking';
import { readJson, writeJson, type KeyValueStorage } from './storage';

/** In-memory "database" of the mock server, persisted to storage after every write. */
export interface BookingStore {
  /** Bookings of one date, sorted by start. */
  list(date: DateString): Booking[];
  get(id: string): Booking | undefined;
  insert(booking: Omit<Booking, 'id'>): Booking;
  replace(booking: Booking): Booking;
  remove(id: string): boolean;
  /** Drops all data and re-seeds. */
  reset(): void;
}

export interface BookingStoreOptions {
  storage: KeyValueStorage;
  /** Initial data, used on the first run and after `reset()`. */
  seed: () => Booking[];
  createId?: () => string;
}

const STORAGE_KEY = 'mrb:bookings:v1';
const storedSchema = z.array(bookingSchema);

const byStart = (a: Booking, b: Booking) => toMinutes(a.start) - toMinutes(b.start);

/** Drops `title: undefined`, so stored objects match what JSON would return. */
function normalize(booking: Booking): Booking {
  const { title, ...rest } = booking;
  return title ? { ...rest, title } : rest;
}

export function createBookingStore({
  storage,
  seed,
  createId = () => crypto.randomUUID(),
}: BookingStoreOptions): BookingStore {
  const bookings = new Map<string, Booking>();

  const load = (items: Booking[]) => {
    bookings.clear();
    items.forEach((b) => bookings.set(b.id, normalize(b)));
  };
  const persist = () => writeJson(storage, STORAGE_KEY, [...bookings.values()]);
  const readStored = () => readJson(storage, STORAGE_KEY, (v) => storedSchema.safeParse(v).data);

  /**
   * Storage is the source of truth: every operation re-reads it, so several tabs act
   * as several clients of one server (a stale tab gets a real 409 instead of
   * overwriting another tab's data). Unreadable storage keeps the in-memory state.
   */
  const sync = () => {
    const stored = readStored();
    if (stored) load(stored);
  };

  if (readStored()) {
    sync();
  } else {
    load(seed());
    persist();
  }

  return {
    list: (date) => {
      sync();
      return [...bookings.values()].filter((b) => b.date === date).sort(byStart);
    },
    get: (id) => {
      sync();
      return bookings.get(id);
    },
    insert: (input) => {
      sync();
      const booking = normalize({ ...input, id: createId() });
      bookings.set(booking.id, booking);
      persist();
      return booking;
    },
    replace: (booking) => {
      sync();
      const normalized = normalize(booking);
      bookings.set(normalized.id, normalized);
      persist();
      return normalized;
    },
    remove: (id) => {
      sync();
      const removed = bookings.delete(id);
      if (removed) persist();
      return removed;
    },
    reset: () => {
      load(seed());
      persist();
    },
  };
}
