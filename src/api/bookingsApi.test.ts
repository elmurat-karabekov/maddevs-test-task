/**
 * Contract test: the real HTTP client against the real mock handlers.
 * Proves both sides of `api/contract.ts` agree.
 */
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { nowAt, TOMORROW } from '../domain/booking/testUtils';
import { createDevSettingsStore } from '../mocks/devSettings';
import { createHandlers } from '../mocks/handlers';
import { createMemoryStorage } from '../mocks/storage';
import { createBookingStore } from '../mocks/store';
import { createHttpBookingsApi } from './bookingsApi';
import { ApiError } from './types';

const BASE = 'http://localhost/api';
const api = createHttpBookingsApi({ baseUrl: BASE });
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

beforeEach(() => {
  const storage = createMemoryStorage();
  const settings = createDevSettingsStore(storage);
  settings.update({ latency: 'none' });
  const store = createBookingStore({
    storage,
    seed: () => [
      { id: 'morning', date: TOMORROW, start: '10:00', end: '11:00', title: 'Планёрка' },
    ],
  });
  server.use(
    ...createHandlers({
      store,
      settings,
      now: () => nowAt('10:10'),
      bookingsUrl: `${BASE}/bookings`,
    })
  );
});

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (error: unknown) => error as ApiError
  );

describe('HTTP BookingsApi ⇄ mock server', () => {
  it('create → list → update → remove', async () => {
    const created = await api.create({
      date: TOMORROW,
      start: '12:00',
      end: '13:00',
      title: 'Синк',
    });
    expect(created).toMatchObject({ date: TOMORROW, start: '12:00', end: '13:00', title: 'Синк' });

    expect((await api.list(TOMORROW)).map((b) => b.id)).toEqual(['morning', created.id]);

    const updated = await api.update(created.id, { end: '13:30' });
    expect(updated.end).toBe('13:30');

    await expect(api.remove(created.id)).resolves.toBeUndefined();
    expect((await api.list(TOMORROW)).map((b) => b.id)).toEqual(['morning']);
  });

  it('409 becomes ApiError CONFLICT with the conflicting booking', async () => {
    const error = await rejection(api.create({ date: TOMORROW, start: '10:30', end: '11:30' }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      conflictingBooking: { id: 'morning', title: 'Планёрка' },
    });
  });

  it('400 becomes ApiError VALIDATION with details', async () => {
    const error = await rejection(api.create({ date: TOMORROW, start: '12:00', end: '15:00' }));
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION' });
    expect(error.details[0]?.field).toBe('end');
  });

  it('404 becomes ApiError NOT_FOUND', async () => {
    const error = await rejection(api.remove('missing'));
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('encodes ids in the URL', async () => {
    const error = await rejection(api.update('a/b?c', { end: '12:00' }));
    expect(error.code).toBe('NOT_FOUND');
  });
});
