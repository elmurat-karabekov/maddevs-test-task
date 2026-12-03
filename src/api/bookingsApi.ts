import { z } from 'zod';
import {
  bookingSchema,
  type Booking,
  type BookingInput,
  type BookingPatch,
  type DateString,
} from '../domain/booking';
import { API_BASE_PATH } from './contract';
import { createHttpClient, type HttpClientOptions } from './http';

/**
 * Everything the UI can do with bookings. Hooks depend on this interface only,
 * so the transport (HTTP, a fake in tests, another backend) is replaceable.
 * All methods reject with `ApiError`.
 */
export interface BookingsApi {
  list(date: DateString, options?: { signal?: AbortSignal }): Promise<Booking[]>;
  create(input: BookingInput): Promise<Booking>;
  update(id: string, patch: BookingPatch): Promise<Booking>;
  remove(id: string): Promise<void>;
}

const bookingListSchema = z.array(bookingSchema);

export function createHttpBookingsApi(options: HttpClientOptions): BookingsApi {
  const request = createHttpClient(options);
  const item = (id: string) => `/bookings/${encodeURIComponent(id)}`;

  return {
    list: (date, { signal } = {}) =>
      request('/bookings', {
        query: { date },
        schema: bookingListSchema,
        ...(signal && { signal }),
      }),
    create: (input) => request('/bookings', { method: 'POST', body: input, schema: bookingSchema }),
    update: (id, patch) =>
      request(item(id), { method: 'PATCH', body: patch, schema: bookingSchema }),
    remove: (id) => request(item(id), { method: 'DELETE' }),
  };
}

/** `VITE_API_BASE_URL` points to a real backend; otherwise `/api` (served by the mock). */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || API_BASE_PATH;

/** The app-wide instance. Components never use it directly, only through `api/queries`. */
export const bookingsApi: BookingsApi = createHttpBookingsApi({ baseUrl: API_BASE_URL });
