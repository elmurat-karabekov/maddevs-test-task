/**
 * Wire contract of the bookings API, shared by the HTTP client and the mock server.
 * A real backend would implement exactly this.
 *
 *   GET    /api/bookings?date=YYYY-MM-DD   → 200 Booking[]
 *   POST   /api/bookings                   → 201 Booking   | 400 | 409
 *   PATCH  /api/bookings/:id               → 200 Booking   | 400 | 404 | 409   (400 READ_ONLY if started)
 *   DELETE /api/bookings/:id               → 204           | 400 | 404         (400 READ_ONLY if started)
 *   Any endpoint                           → 500 on server failure
 */
import type { Booking } from '../domain/booking';

export const API_BASE_PATH = '/api';
export const BOOKINGS_PATH = `${API_BASE_PATH}/bookings`;

/**
 * - `VALIDATION` (400): malformed request or a business rule is violated.
 * - `READ_ONLY` (400): the booking has already started, so it can't be changed or deleted.
 * - `CONFLICT` (409): the request is valid, but the time is taken.
 * - `NOT_FOUND` (404): no booking with this id.
 * - `INTERNAL` (500): server failure.
 */
export type ApiErrorCode = 'VALIDATION' | 'READ_ONLY' | 'CONFLICT' | 'NOT_FOUND' | 'INTERNAL';

export interface ApiFieldError {
  /** `date` | `start` | `end` | `title`, or `''` for the whole request. */
  field: string;
  message: string;
}

/** Body of every non-2xx response. */
export interface ApiErrorBody {
  code: ApiErrorCode;
  /** Human-readable message (Russian), safe to show to the user. */
  message: string;
  /** Per-field details for `VALIDATION`. */
  details?: ApiFieldError[];
  /** The booking that occupies the requested time, for `CONFLICT`. */
  conflictingBooking?: Booking;
}
