import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient, shouldRetry } from '../app/queryClient';
import type { Booking } from '../domain/booking';
import { TODAY, TOMORROW } from '../domain/booking/testUtils';
import type { BookingsApi } from './bookingsApi';
import { removeBooking, upsertBooking } from './bookingsCache';
import { bookingKeys, bookingMutations, bookingsQueryOptions, isStaleDataError } from './queries';
import { ApiError } from './types';

const b = (id: string, start: string, end: string, date = TOMORROW): Booking => ({
  id,
  date,
  start,
  end,
});
const morning = b('morning', '10:00', '11:00');
const noon = b('noon', '12:00', '13:00');
const stolen = b('stolen', '14:00', '14:30');

const conflict = () =>
  new ApiError({ status: 409, code: 'CONFLICT', message: 'Занято', conflictingBooking: stolen });
const validation = () => new ApiError({ status: 400, code: 'VALIDATION', message: 'Плохо' });

/** A fake server: writes change its data, `list` returns what it holds at the moment. */
function setup() {
  let server: Booking[] = [morning, noon];
  let nextId = 0;
  const api = {
    list: vi.fn<BookingsApi['list']>((date) =>
      // sorted by start, like the real server (HH:mm sorts as a string)
      Promise.resolve(
        server.filter((x) => x.date === date).sort((x, y) => x.start.localeCompare(y.start))
      )
    ),
    create: vi.fn<BookingsApi['create']>((input) => {
      const created = { ...input, id: `new-${++nextId}` };
      server = [...server, created];
      return Promise.resolve(created);
    }),
    update: vi.fn<BookingsApi['update']>((id, patch) => {
      const current = server.find((x) => x.id === id);
      if (!current) return Promise.reject(new Error('not in fake server'));
      const updated = { ...current, ...patch };
      server = server.map((x) => (x.id === id ? updated : x));
      return Promise.resolve(updated);
    }),
    remove: vi.fn<BookingsApi['remove']>((id) => {
      server = server.filter((x) => x.id !== id);
      return Promise.resolve();
    }),
  } satisfies BookingsApi;
  // staleTime: Infinity, so only explicit invalidation triggers a refetch (makes call counts exact).
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const day = (date = TOMORROW) => client.getQueryData<Booking[]>(bookingKeys.byDate(date));
  /** Loads a day and keeps it "on screen": an active observer, like a mounted component. */
  const load = async (date = TOMORROW) => {
    const options = bookingsQueryOptions(api, date);
    await client.fetchQuery(options);
    new QueryObserver(client, options).subscribe(() => undefined);
  };
  const setServer = (next: Booking[]) => {
    server = next;
  };
  return { api, client, day, load, setServer };
}

const run = <TData, TVariables>(
  client: QueryClient,
  options: ConstructorParameters<typeof MutationObserver<TData, ApiError, TVariables>>[1],
  variables: TVariables
) => new MutationObserver(client, options).mutate(variables);

describe('bookings mutations: cache policy', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(async () => {
    t = setup();
    await t.load();
  });

  it('create success: the booking is in the cache right away, before any refetch', async () => {
    t.api.list.mockImplementation(() => new Promise(() => undefined)); // refetch never finishes
    await run(t.client, bookingMutations.create(t.api, t.client), {
      date: TOMORROW,
      start: '11:00',
      end: '12:00',
    });
    expect(t.day()?.map((x) => x.id)).toEqual(['morning', 'new-1', 'noon']); // sorted
  });

  it('create success: then refetches in the background', async () => {
    await run(t.client, bookingMutations.create(t.api, t.client), {
      date: TOMORROW,
      start: '11:00',
      end: '12:00',
    });
    await vi.waitFor(() => expect(t.api.list).toHaveBeenCalledTimes(2));
    expect(t.day()?.map((x) => x.id)).toEqual(['morning', 'new-1', 'noon']);
  });

  it('rule 8: on 409 the error arrives only after the list is refetched', async () => {
    t.api.create.mockImplementation(() => {
      t.setServer([morning, noon, stolen]); // "another user" was faster
      return Promise.reject(conflict());
    });

    const error = await run(t.client, bookingMutations.create(t.api, t.client), {
      date: TOMORROW,
      start: '14:00',
      end: '15:00',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    // at the moment the UI sees the error, the cache already has the fresh list
    expect(t.day()?.map((x) => x.id)).toEqual(['morning', 'noon', 'stolen']);
    expect(t.api.list).toHaveBeenCalledTimes(2);
  });

  it('a validation error does not refetch', async () => {
    t.api.create.mockRejectedValue(validation());
    await run(t.client, bookingMutations.create(t.api, t.client), {
      date: TOMORROW,
      start: '14:00',
      end: '17:00',
    }).catch(() => undefined);
    expect(t.api.list).toHaveBeenCalledTimes(1);
  });

  it('update success replaces the booking in place', async () => {
    await run(t.client, bookingMutations.update(t.api, t.client), {
      id: morning.id,
      date: TOMORROW,
      patch: { end: '11:30' },
    });
    expect(t.day()?.find((x) => x.id === 'morning')?.end).toBe('11:30');
  });

  it('update moving to another date removes it from the old day and adds it to the new one', async () => {
    await t.load(TODAY);
    await run(t.client, bookingMutations.update(t.api, t.client), {
      id: morning.id,
      date: TOMORROW,
      patch: { date: TODAY },
    });
    expect(t.day(TOMORROW)?.map((x) => x.id)).not.toContain('morning');
    expect(t.day(TODAY)?.map((x) => x.id)).toContain('morning');
  });

  it('update 404 refetches before surfacing the error', async () => {
    t.api.update.mockImplementation(() => {
      t.setServer([noon]); // deleted by someone else
      return Promise.reject(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Нет' }));
    });
    await run(t.client, bookingMutations.update(t.api, t.client), {
      id: morning.id,
      date: TOMORROW,
      patch: { end: '11:30' },
    }).catch(() => undefined);
    expect(t.day()?.map((x) => x.id)).toEqual(['noon']);
  });

  it('remove success drops the booking from the cache', async () => {
    await run(t.client, bookingMutations.remove(t.api, t.client), { id: 'noon', date: TOMORROW });
    expect(t.day()?.map((x) => x.id)).toEqual(['morning']);
  });
});

describe('isStaleDataError', () => {
  it.each([
    ['CONFLICT', 409, true],
    ['NOT_FOUND', 404, true],
    ['READ_ONLY', 400, true],
    ['VALIDATION', 400, false],
    ['INTERNAL', 500, false],
    ['NETWORK', 0, false],
  ] as const)('%s → %s', (code, status, expected) => {
    expect(isStaleDataError(new ApiError({ status, code, message: '' }))).toBe(expected);
  });

  it('false for non-API errors', () => {
    expect(isStaleDataError(new Error('x'))).toBe(false);
  });
});

describe('bookingsCache', () => {
  it('upsert replaces by id and keeps the order by start', () => {
    expect(upsertBooking([noon, morning], { ...noon, start: '09:00' }).map((x) => x.id)).toEqual([
      'noon',
      'morning',
    ]);
    expect(upsertBooking(undefined, morning)).toEqual([morning]);
  });

  it('remove keeps an empty cache empty', () => {
    expect(removeBooking(undefined, 'x')).toBeUndefined();
    expect(removeBooking([morning, noon], 'morning')).toEqual([noon]);
  });
});

describe('query client retry policy', () => {
  it.each([
    [new ApiError({ status: 0, code: 'NETWORK', message: '' }), 0, true],
    [new ApiError({ status: 500, code: 'INTERNAL', message: '' }), 0, true],
    [new ApiError({ status: 500, code: 'INTERNAL', message: '' }), 1, false], // once only
    [new ApiError({ status: 404, code: 'NOT_FOUND', message: '' }), 0, false],
    [new ApiError({ status: 400, code: 'VALIDATION', message: '' }), 0, false],
  ])('%s after %i failures → %s', (error, failures, expected) => {
    expect(shouldRetry(failures, error)).toBe(expected);
  });

  it('mutations are never retried', () => {
    expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});
