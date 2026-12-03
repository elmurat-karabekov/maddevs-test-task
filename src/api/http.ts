import { z } from 'zod';
import { bookingSchema } from '../domain/booking';
import type { ApiErrorCode } from './contract';
import { ApiError, type ClientErrorCode } from './types';

export const FALLBACK_MESSAGES: Record<ClientErrorCode, string> = {
  VALIDATION: 'Проверьте введённые данные',
  READ_ONLY: 'Бронь уже началась — изменить или удалить её нельзя',
  CONFLICT: 'Это время уже занято',
  NOT_FOUND: 'Бронь не найдена — возможно, её уже удалили',
  INTERNAL: 'Ошибка сервера. Попробуйте ещё раз',
  NETWORK: 'Нет связи с сервером. Проверьте подключение и попробуйте ещё раз',
  UNKNOWN: 'Что-то пошло не так. Попробуйте ещё раз',
};

const API_ERROR_CODES = [
  'VALIDATION',
  'READ_ONLY',
  'CONFLICT',
  'NOT_FOUND',
  'INTERNAL',
] as const satisfies readonly ApiErrorCode[];

/** Error body, parsed leniently: every field is optional, unknown values are dropped. */
const errorBodySchema = z.object({
  code: z.enum(API_ERROR_CODES).optional().catch(undefined),
  message: z.string().min(1).optional().catch(undefined),
  details: z
    .array(z.object({ field: z.string(), message: z.string() }))
    .optional()
    .catch(undefined),
  conflictingBooking: bookingSchema.optional().catch(undefined),
});

function codeFromStatus(status: number): ClientErrorCode {
  if (status === 400 || status === 422) return 'VALIDATION';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status >= 500) return 'INTERNAL';
  return 'UNKNOWN';
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined; // not JSON (e.g. an HTML error page from a proxy)
  }
  const parsed = errorBodySchema.safeParse(body).data ?? {};
  const code = parsed.code ?? codeFromStatus(response.status);

  return new ApiError({
    status: response.status,
    code,
    message: parsed.message ?? FALLBACK_MESSAGES[code],
    ...(parsed.details && { details: parsed.details }),
    ...(parsed.conflictingBooking && { conflictingBooking: parsed.conflictingBooking }),
  });
}

const isAbortError = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';

// ---------------------------------------------------------------------------

export interface HttpClientOptions {
  /** e.g. `/api` or `https://api.example.com/api`; no trailing slash. */
  baseUrl: string;
  fetch?: typeof fetch;
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Validates the 2xx response body. Required unless the response has no body (204). */
  schema?: z.ZodType<T>;
}

export type HttpClient = <T = void>(path: string, options?: RequestOptions<T>) => Promise<T>;

/**
 * A thin `fetch` wrapper: JSON in and out, and every failure becomes an `ApiError`
 * (only request cancellation is rethrown as is, so TanStack Query can handle it).
 */
export function createHttpClient({
  baseUrl,
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
}: HttpClientOptions): HttpClient {
  return async function request<T>(
    path: string,
    { method = 'GET', query, body, signal, schema }: RequestOptions<T> = {}
  ): Promise<T> {
    const search = query ? `?${new URLSearchParams(query).toString()}` : '';

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}${search}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        ...(signal && { signal }),
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new ApiError({ status: 0, code: 'NETWORK', message: FALLBACK_MESSAGES.NETWORK });
    }

    if (!response.ok) throw await toApiError(response);
    if (response.status === 204 || !schema) return undefined as T;

    try {
      return schema.parse(await response.json());
    } catch {
      throw new ApiError({
        status: response.status,
        code: 'UNKNOWN',
        message: 'Сервер вернул некорректный ответ',
      });
    }
  };
}
