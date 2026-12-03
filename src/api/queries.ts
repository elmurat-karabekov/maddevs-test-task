import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type MutationOptions,
  type QueryClient,
} from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type { Booking, BookingInput, BookingPatch, DateString } from '../domain/booking';
import { bookingsApi, type BookingsApi } from './bookingsApi';
import { removeBooking, upsertBooking } from './bookingsCache';
import { isApiErrorCode, type ApiError } from './types';

/**
 * The `BookingsApi` the hooks use. Defaults to the HTTP implementation;
 * tests or another backend can provide a different one: `<BookingsApiContext value={fake}>`.
 */
export const BookingsApiContext = createContext<BookingsApi>(bookingsApi);
const useBookingsApi = () => useContext(BookingsApiContext);

export const bookingKeys = {
  all: ['bookings'] as const,
  byDate: (date: DateString) => ['bookings', date] as const,
};

/**
 * Errors meaning "your view of the data is outdated": someone else took the time (409),
 * deleted the booking (404), or the booking has started meanwhile (READ_ONLY).
 */
export function isStaleDataError(error: unknown): error is ApiError {
  return isApiErrorCode(error, 'CONFLICT', 'NOT_FOUND', 'READ_ONLY');
}

// ---------------------------------------------------------------------------
// Options factories: plain functions of (api, client), testable without React.
// The hooks below only wire them to the context.
// ---------------------------------------------------------------------------

export const bookingsQueryOptions = (api: BookingsApi, date: DateString) =>
  queryOptions<Booking[], ApiError>({
    queryKey: bookingKeys.byDate(date),
    queryFn: ({ signal }) => api.list(date, { signal }),
  });

const invalidateDate = (client: QueryClient, date: DateString) =>
  client.invalidateQueries({ queryKey: bookingKeys.byDate(date) });

const setDay = (
  client: QueryClient,
  date: DateString,
  update: (list: Booking[] | undefined) => Booking[] | undefined
) => client.setQueryData<Booking[]>(bookingKeys.byDate(date), update);

/**
 * Cache policy shared by all mutations:
 * - success: update the cached list at once (no flicker), then refetch in the background;
 * - stale-data error: refetch and **wait** (the returned promise is awaited by TanStack),
 *   so the error reaches the UI together with the fresh list. Rule 8: show the message
 *   and the updated bookings at the same time;
 * - other errors (validation, network, 500): nothing changed on the server, keep the cache.
 */
function refetchOnStaleError(client: QueryClient, error: unknown, dates: DateString[]) {
  if (!isStaleDataError(error)) return undefined;
  return Promise.all([...new Set(dates)].map((date) => invalidateDate(client, date)));
}

export interface UpdateBookingVariables {
  id: string;
  /** Current date of the booking (its cached list); `patch.date` may move it. */
  date: DateString;
  patch: BookingPatch;
}

export interface DeleteBookingVariables {
  id: string;
  date: DateString;
}

export const bookingMutations = {
  create: (
    api: BookingsApi,
    client: QueryClient
  ): MutationOptions<Booking, ApiError, BookingInput> => ({
    mutationFn: (input) => api.create(input),
    onSuccess: (booking) => {
      setDay(client, booking.date, (list) => upsertBooking(list, booking));
      void invalidateDate(client, booking.date);
    },
    onError: (error, input) => refetchOnStaleError(client, error, [input.date]),
  }),

  update: (
    api: BookingsApi,
    client: QueryClient
  ): MutationOptions<Booking, ApiError, UpdateBookingVariables> => ({
    mutationFn: ({ id, patch }) => api.update(id, patch),
    onSuccess: (booking, { date }) => {
      if (booking.date !== date) {
        setDay(client, date, (list) => removeBooking(list, booking.id));
        void invalidateDate(client, date);
      }
      setDay(client, booking.date, (list) => upsertBooking(list, booking));
      void invalidateDate(client, booking.date);
    },
    onError: (error, { date, patch }) =>
      refetchOnStaleError(client, error, [date, patch.date ?? date]),
  }),

  remove: (
    api: BookingsApi,
    client: QueryClient
  ): MutationOptions<unknown, ApiError, DeleteBookingVariables> => ({
    mutationFn: ({ id }) => api.remove(id),
    onSuccess: (_, { id, date }) => {
      setDay(client, date, (list) => removeBooking(list, id));
      void invalidateDate(client, date);
    },
    onError: (error, { date }) => refetchOnStaleError(client, error, [date]),
  }),
};

// ---------------------------------------------------------------------------
// Hooks: the only API surface components use.
// ---------------------------------------------------------------------------

export function useBookings(date: DateString) {
  return useQuery(bookingsQueryOptions(useBookingsApi(), date));
}

export function useCreateBooking() {
  return useMutation(bookingMutations.create(useBookingsApi(), useQueryClient()));
}

export function useUpdateBooking() {
  return useMutation(bookingMutations.update(useBookingsApi(), useQueryClient()));
}

export function useDeleteBooking() {
  return useMutation(bookingMutations.remove(useBookingsApi(), useQueryClient()));
}
