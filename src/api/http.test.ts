import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Booking } from '../domain/booking';
import { createHttpClient, FALLBACK_MESSAGES } from './http';
import { ApiError } from './types';

const booking: Booking = { id: 'b1', date: '2026-12-04', start: '10:00', end: '11:00' };
const bookingShape = z.object({ id: z.string() });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function setup(response: Response | (() => Promise<Response>)) {
  const fetch = vi.fn<typeof globalThis.fetch>(
    typeof response === 'function' ? response : () => Promise.resolve(response)
  );
  return { fetch, request: createHttpClient({ baseUrl: 'https://api.test/api', fetch }) };
}

/** Runs the request and returns the thrown `ApiError`. */
async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('createHttpClient: requests', () => {
  it('builds the URL with query and sends JSON', async () => {
    const { fetch, request } = setup(json(booking, 201));
    await request('/bookings', {
      method: 'POST',
      query: { date: '2026-12-04' },
      body: { start: '10:00' },
      schema: bookingShape,
    });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.test/api/bookings?date=2026-12-04');
    expect(init).toMatchObject({
      method: 'POST',
      body: '{"start":"10:00"}',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    });
  });

  it('does not send a body or Content-Type for GET', async () => {
    const { fetch, request } = setup(json([]));
    await request('/bookings', { schema: z.array(bookingShape) });
    const init = fetch.mock.calls[0]?.[1];
    expect(init).not.toHaveProperty('body');
    expect(init?.headers).not.toHaveProperty('Content-Type');
  });

  it('passes the abort signal', async () => {
    const { fetch, request } = setup(json([]));
    const controller = new AbortController();
    await request('/bookings', { signal: controller.signal, schema: z.array(bookingShape) });
    expect(fetch.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });
});

describe('createHttpClient: responses', () => {
  it('returns the parsed body', async () => {
    const { request } = setup(json(booking));
    await expect(request('/x', { schema: bookingShape })).resolves.toEqual({ id: 'b1' });
  });

  it('returns undefined for 204', async () => {
    const { request } = setup(new Response(null, { status: 204 }));
    await expect(request('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('UNKNOWN when a 2xx body does not match the schema', async () => {
    const { request } = setup(json({ unexpected: true }));
    const error = await failure(request('/x', { schema: bookingShape }));
    expect(error).toMatchObject({ status: 200, code: 'UNKNOWN' });
  });
});

describe('createHttpClient: errors', () => {
  it('maps a server error body, including the conflicting booking', async () => {
    const { request } = setup(
      json({ code: 'CONFLICT', message: 'Время пересекается', conflictingBooking: booking }, 409)
    );
    const error = await failure(request('/x'));
    expect(error).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Время пересекается',
      conflictingBooking: booking,
      details: [],
    });
  });

  it('keeps validation details', async () => {
    const details = [{ field: 'end', message: 'Слишком долго' }];
    const { request } = setup(json({ code: 'VALIDATION', message: 'Слишком долго', details }, 400));
    expect((await failure(request('/x'))).details).toEqual(details);
  });

  it('maps READ_ONLY', async () => {
    const { request } = setup(json({ code: 'READ_ONLY', message: 'Нельзя' }, 400));
    expect((await failure(request('/x'))).code).toBe('READ_ONLY');
  });

  it.each([
    [400, 'VALIDATION'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [500, 'INTERNAL'],
    [503, 'INTERNAL'],
    [418, 'UNKNOWN'],
  ] as const)('falls back to the status for a non-JSON body: %i → %s', async (status, code) => {
    const { request } = setup(new Response('<html>Bad gateway</html>', { status }));
    const error = await failure(request('/x'));
    expect(error).toMatchObject({ status, code, message: FALLBACK_MESSAGES[code] });
  });

  it('ignores unknown codes and malformed fields in the error body', async () => {
    const { request } = setup(
      json({ code: 'TEAPOT', message: 42, conflictingBooking: { id: 1 } }, 409)
    );
    const error = await failure(request('/x'));
    expect(error).toMatchObject({ code: 'CONFLICT', message: FALLBACK_MESSAGES.CONFLICT });
    expect(error.conflictingBooking).toBeUndefined();
  });

  it('NETWORK when fetch throws', async () => {
    const { request } = setup(() => Promise.reject(new TypeError('Failed to fetch')));
    const error = await failure(request('/x'));
    expect(error).toMatchObject({ status: 0, code: 'NETWORK', message: FALLBACK_MESSAGES.NETWORK });
  });

  it('rethrows cancellation as is', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    const { request } = setup(() => Promise.reject(abort));
    await expect(request('/x')).rejects.toBe(abort);
  });
});
