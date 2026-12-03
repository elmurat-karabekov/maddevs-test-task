import type { Booking } from '../domain/booking';
import type { ApiErrorCode, ApiFieldError } from './contract';

/**
 * Error codes the client can see: the server's codes plus two client-side ones.
 * - `NETWORK`: the request never got a response (offline, DNS, CORS…).
 * - `UNKNOWN`: an unexpected status or a malformed response.
 */
export type ClientErrorCode = ApiErrorCode | 'NETWORK' | 'UNKNOWN';

export interface ApiErrorInit {
  /** HTTP status; `0` when there was no response. */
  status: number;
  code: ClientErrorCode;
  message: string;
  details?: ApiFieldError[];
  conflictingBooking?: Booking;
}

/**
 * The only error type the API layer throws (except request cancellation).
 * `message` is always user-facing Russian text.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details: ApiFieldError[];
  readonly conflictingBooking: Booking | undefined;

  constructor({ status, code, message, details = [], conflictingBooking }: ApiErrorInit) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.conflictingBooking = conflictingBooking;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isApiErrorCode(error: unknown, ...codes: ClientErrorCode[]): error is ApiError {
  return isApiError(error) && codes.includes(error.code);
}

/** A 4xx means the request itself is wrong: retrying it won't help. */
export function isClientError(error: unknown): boolean {
  return isApiError(error) && error.status >= 400 && error.status < 500;
}
