import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ApiErrorBody } from '../api/contract';
import type { Booking } from '../domain/booking';
import { nowAt, TODAY, TOMORROW, YESTERDAY } from '../domain/booking/testUtils';
import { createDevSettingsStore, type DevSettings, type DevSettingsStore } from './devSettings';
import { ANOTHER_USER_TITLE, createHandlers } from './handlers';
import { createMemoryStorage } from './storage';
import { createBookingStore, type BookingStore } from './store';

const URL_BASE = 'http://localhost/api/bookings';

const seed = (): Booking[] => [
  { id: 'past', date: TODAY, start: '09:00', end: '10:00', title: 'Утро' },
  { id: 'today', date: TODAY, start: '12:00', end: '13:00' },
  { id: 'morning', date: TOMORROW, start: '10:00', end: '11:00', title: 'Планёрка' },
  { id: 'noon', date: TOMORROW, start: '12:00', end: '13:00' },
];

let store: BookingStore;
let settings: DevSettingsStore;
let randomValue = 0.99;

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

beforeEach(() => {
  const storage = createMemoryStorage();
  let id = 0;
  store = createBookingStore({ storage, seed, createId: () => `new-${++id}` });
  settings = createDevSettingsStore(storage);
  settings.update({ latency: 'none' });
  randomValue = 0.99;
  server.use(
    ...createHandlers({
      store,
      settings,
      now: () => nowAt('10:10'),
      random: () => randomValue,
      bookingsUrl: URL_BASE,
    })
  );
});

afterEach(() => server.resetHandlers());

// ---------------------------------------------------------------------------

async function call<T = unknown>(method: string, path = '', body?: unknown) {
  const res = await fetch(`${URL_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const data = res.status === 204 ? undefined : ((await res.json()) as T);
  return { status: res.status, data };
}

const configure = (patch: Partial<DevSettings>) => settings.update(patch);

// ---------------------------------------------------------------------------

describe('GET /api/bookings', () => {
  it('returns the bookings of a date sorted by start', async () => {
    store.insert({ date: TOMORROW, start: '09:00', end: '09:30' });
    const { status, data } = await call<Booking[]>('GET', `?date=${TOMORROW}`);
    expect(status).toBe(200);
    expect(data?.map((b) => b.start)).toEqual(['09:00', '10:00', '12:00']);
  });

  it('returns [] for a date without bookings', async () => {
    expect(await call('GET', '?date=2027-01-01')).toEqual({ status: 200, data: [] });
  });

  it.each(['', '?date=', '?date=2026-02-30', '?date=03.12.2026'])(
    '400 for a missing or invalid date "%s"',
    async (query) => {
      const { status, data } = await call<ApiErrorBody>('GET', query);
      expect(status).toBe(400);
      expect(data?.code).toBe('VALIDATION');
    }
  );
});

describe('POST /api/bookings', () => {
  it('201: creates a booking and persists it', async () => {
    const { status, data } = await call<Booking>('POST', '', {
      date: TOMORROW,
      start: '11:00',
      end: '12:00',
      title: '  Синк  ',
    });
    expect(status).toBe(201);
    expect(data).toEqual({
      id: 'new-1',
      date: TOMORROW,
      start: '11:00',
      end: '12:00',
      title: 'Синк',
    });
    expect(store.get('new-1')).toEqual(data);
  });

  it('201: touching neighbours on both sides is allowed', async () => {
    const { status } = await call('POST', '', { date: TOMORROW, start: '11:00', end: '12:00' });
    expect(status).toBe(201);
  });

  it('409: conflict returns the conflicting booking', async () => {
    const { status, data } = await call<ApiErrorBody>('POST', '', {
      date: TOMORROW,
      start: '10:30',
      end: '11:30',
    });
    expect(status).toBe(409);
    expect(data).toMatchObject({
      code: 'CONFLICT',
      message: 'Время пересекается с бронью 10:00–11:00 «Планёрка»',
      conflictingBooking: { id: 'morning' },
    });
  });

  it.each([
    ['outside the workday', { date: TOMORROW, start: '17:30', end: '18:30' }, 'end'],
    ['too long', { date: TOMORROW, start: '14:00', end: '16:30' }, 'end'],
    ['off grid', { date: TOMORROW, start: '14:15', end: '15:00' }, 'start'],
    ['past time today', { date: TODAY, start: '10:00', end: '10:30' }, 'start'],
    ['past date', { date: YESTERDAY, start: '14:00', end: '15:00' }, 'date'],
    ['malformed time', { date: TOMORROW, start: '9:00', end: '10:00' }, 'start'],
    ['missing fields', { date: TOMORROW }, 'start'],
  ])('400: %s', async (_, body, field) => {
    const { status, data } = await call<ApiErrorBody>('POST', '', body);
    expect(status).toBe(400);
    expect(data?.code).toBe('VALIDATION');
    expect(data?.details?.[0]?.field).toBe(field);
  });

  // Rule precedence: 409 means "valid, but the time is taken". If the input also breaks
  // another rule, the client must fix that first, so the answer is 400 without the conflict.
  it.each([
    ['off grid', { date: TOMORROW, start: '10:15', end: '11:00' }, 'start'],
    ['too long', { date: TOMORROW, start: '10:00', end: '13:00' }, 'end'],
    ['outside the workday', { date: TOMORROW, start: '08:30', end: '10:30' }, 'start'],
  ])('400 (not 409): %s + overlap', async (_, body, field) => {
    const { status, data } = await call<ApiErrorBody>('POST', '', body);
    expect(status).toBe(400);
    expect(data?.code).toBe('VALIDATION');
    expect(data?.conflictingBooking).toBeUndefined();
    expect(data?.details?.map((d) => d.field)).toEqual([field]);
    expect(store.list(TOMORROW)).toHaveLength(2); // nothing created
  });

  it('400 for a body that is not JSON', async () => {
    const { status } = await call('POST', '', 'not json');
    expect(status).toBe(400);
  });
});

describe('PATCH /api/bookings/:id', () => {
  it('200: rule 7, saving an unchanged booking does not conflict with itself', async () => {
    const { status, data } = await call<Booking>('PATCH', '/morning', {
      start: '10:00',
      end: '11:00',
    });
    expect(status).toBe(200);
    expect(data).toEqual(store.get('morning'));
  });

  it('200: extends a booking over its own time and up to the neighbour', async () => {
    const { status, data } = await call<Booking>('PATCH', '/morning', { end: '12:00' });
    expect(status).toBe(200);
    expect(data).toMatchObject({ start: '10:00', end: '12:00', title: 'Планёрка' });
  });

  it('200: an empty title clears it, an omitted title keeps it', async () => {
    await call('PATCH', '/morning', { end: '10:30' });
    expect(store.get('morning')?.title).toBe('Планёрка');
    const { data } = await call<Booking>('PATCH', '/morning', { title: '' });
    expect(data).not.toHaveProperty('title');
  });

  it('409: moving into a neighbour', async () => {
    const { status, data } = await call<ApiErrorBody>('PATCH', '/morning', {
      start: '11:00',
      end: '12:30',
    });
    expect(status).toBe(409);
    expect(data?.conflictingBooking?.id).toBe('noon');
    expect(store.get('morning')?.end).toBe('11:00'); // unchanged
  });

  it('404: unknown id', async () => {
    const { status, data } = await call<ApiErrorBody>('PATCH', '/nope', { end: '12:00' });
    expect(status).toBe(404);
    expect(data?.code).toBe('NOT_FOUND');
  });

  it('400 READ_ONLY: a booking that already started', async () => {
    const { status, data } = await call<ApiErrorBody>('PATCH', '/past', { title: 'x' });
    expect(status).toBe(400);
    expect(data?.code).toBe('READ_ONLY');
    expect(store.get('past')?.title).toBe('Утро');
  });

  it('400 (not 409): off-grid edit that overlaps a neighbour', async () => {
    const { status, data } = await call<ApiErrorBody>('PATCH', '/morning', {
      start: '11:45',
      end: '12:30',
    });
    expect(status).toBe(400);
    expect(data?.code).toBe('VALIDATION');
    expect(data?.conflictingBooking).toBeUndefined();
    expect(store.get('morning')?.start).toBe('10:00'); // unchanged
  });

  it('400: invalid patch', async () => {
    const { status } = await call('PATCH', '/morning', { start: '25:00' });
    expect(status).toBe(400);
  });
});

describe('DELETE /api/bookings/:id', () => {
  it('204: deletes', async () => {
    expect(await call('DELETE', '/noon')).toEqual({ status: 204, data: undefined });
    expect(store.get('noon')).toBeUndefined();
  });

  it('404: unknown or already deleted', async () => {
    await call('DELETE', '/noon');
    expect((await call('DELETE', '/noon')).status).toBe(404);
  });

  it('400 READ_ONLY: a booking that already started', async () => {
    const { status, data } = await call<ApiErrorBody>('DELETE', '/past');
    expect(status).toBe(400);
    expect(data?.code).toBe('READ_ONLY');
    expect(store.get('past')).toBeDefined();
  });
});

describe('dev settings', () => {
  it('serverError: every endpoint returns 500', async () => {
    configure({ serverError: true });
    const { status, data } = await call<ApiErrorBody>('GET', `?date=${TOMORROW}`);
    expect(status).toBe(500);
    expect(data?.code).toBe('INTERNAL');
    expect((await call('DELETE', '/noon')).status).toBe(500);
  });

  it('forceConflict: "another user" really takes the slot, then 409; one-shot', async () => {
    configure({ forceConflict: true });
    const body = { date: TOMORROW, start: '14:00', end: '15:00' };

    const { status, data } = await call<ApiErrorBody>('POST', '', body);
    expect(status).toBe(409);
    expect(data?.conflictingBooking).toMatchObject({
      start: '14:00',
      end: '14:30',
      title: ANOTHER_USER_TITLE,
    });
    // the refetch shows the new booking
    const { data: list } = await call<Booking[]>('GET', `?date=${TOMORROW}`);
    expect(list?.map((b) => b.start)).toContain('14:00');
    expect(settings.get().forceConflict).toBe(false);

    // the next request is not forced
    const retry = await call('POST', '', { date: TOMORROW, start: '15:00', end: '16:00' });
    expect(retry.status).toBe(201);
  });

  it('forceConflict on PATCH takes a slot outside the edited booking, so data never overlaps', async () => {
    configure({ forceConflict: true });
    const { status, data } = await call<ApiErrorBody>('PATCH', '/morning', { end: '12:00' });
    expect(status).toBe(409);
    expect(data?.conflictingBooking).toMatchObject({ start: '11:00', end: '11:30' });
    expect(store.get('morning')?.end).toBe('11:00');
  });

  it('forceConflict is skipped when there is nothing to take (shrinking inside own time)', async () => {
    configure({ forceConflict: true });
    expect((await call('PATCH', '/morning', { end: '10:30' })).status).toBe(200);
    expect(settings.get().forceConflict).toBe(true); // still armed for the next write
  });

  it('conflictRate: conflicts when random() < rate', async () => {
    configure({ conflictRate: 0.2 });
    const body = { date: TOMORROW, start: '14:00', end: '15:00' };

    randomValue = 0.5;
    expect((await call('POST', '', body)).status).toBe(201);

    randomValue = 0.1;
    expect((await call('POST', '', { ...body, start: '15:00', end: '16:00' })).status).toBe(409);
  });

  it('validation errors win over a simulated conflict', async () => {
    configure({ forceConflict: true });
    const { status } = await call('POST', '', { date: TOMORROW, start: '14:00', end: '17:00' });
    expect(status).toBe(400);
    expect(settings.get().forceConflict).toBe(true);
  });
});
