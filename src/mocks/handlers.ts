import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type { z } from 'zod';
import { BOOKINGS_PATH, type ApiErrorBody, type ApiFieldError } from '../api/contract';
import {
  bookingInputSchema,
  bookingPatchSchema,
  findConflict,
  isReadOnly,
  isValidDateString,
  SLOT_STEP,
  toMinutes,
  toTime,
  validateBooking,
  type Booking,
  type BookingInput,
  type BookingValidationError,
  type Now,
} from '../domain/booking';
import { LATENCY_RANGE_MS, type DevSettingsStore } from './devSettings';
import type { BookingStore } from './store';

export interface MockServerDeps {
  store: BookingStore;
  settings: DevSettingsStore;
  /** Server clock. */
  now: () => Now;
  /** `Math.random` by default; injected to make conflict simulation testable. */
  random?: () => number;
  /**
   * Where the bookings resource lives. Relative in the browser (resolved against the page);
   * Node has no page, so tests pass an absolute URL.
   */
  bookingsUrl?: string;
}

export const ANOTHER_USER_TITLE = 'Бронь другого сотрудника';

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

function errorResponse(status: number, body: ApiErrorBody) {
  return HttpResponse.json(body, { status });
}

const notFound = () =>
  errorResponse(404, { code: 'NOT_FOUND', message: 'Бронь не найдена — возможно, её уже удалили' });

const readOnly = () =>
  errorResponse(400, {
    code: 'READ_ONLY',
    message: 'Бронь уже началась или прошла — изменить или удалить её нельзя',
  });

function invalidBody(error: z.ZodError) {
  const details: ApiFieldError[] = error.issues.map((issue) => ({
    field: String(issue.path[0] ?? ''),
    message: issue.message,
  }));
  return errorResponse(400, {
    code: 'VALIDATION',
    message: details[0]?.message ?? 'Некорректный запрос',
    details,
  });
}

/** 409 if the only problem is a conflict, 400 for any other rule violation. */
function ruleViolation(errors: BookingValidationError[]) {
  const conflict = errors.find((e) => e.code === 'CONFLICT');
  const others = errors.filter((e) => e.code !== 'CONFLICT');

  if (others.length === 0 && conflict) {
    return errorResponse(409, {
      code: 'CONFLICT',
      message: conflict.message,
      ...(conflict.conflictingBooking && { conflictingBooking: conflict.conflictingBooking }),
    });
  }
  return errorResponse(400, {
    code: 'VALIDATION',
    message: others[0]?.message ?? 'Некорректные данные брони',
    details: others.map(({ field, message }) => ({ field, message })),
  });
}

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined; // fails schema validation → 400
  }
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

export function createHandlers({
  store,
  settings,
  now,
  random = Math.random,
  bookingsUrl = BOOKINGS_PATH,
}: MockServerDeps): HttpHandler[] {
  /** Latency + forced 500. Returns a response to short-circuit with, if any. */
  async function simulateNetwork() {
    const { latency, serverError } = settings.get();
    const [min, max] = LATENCY_RANGE_MS[latency];
    if (max > 0) await delay(min + random() * (max - min));
    if (serverError) {
      return errorResponse(500, {
        code: 'INTERNAL',
        message: 'Сервер временно недоступен. Попробуйте ещё раз',
      });
    }
    return undefined;
  }

  /**
   * Rule 8: the server may report a conflict even if the UI thought the slot was free.
   * Simulates "another user" booking part of the requested time just before us:
   * really inserts a 30-minute booking, so the client's refetch shows it.
   * Returns the 409 response, or `undefined` if no conflict is simulated this time.
   */
  function simulateRaceConflict(input: BookingInput, excludeId?: string) {
    const { forceConflict, conflictRate } = settings.get();
    if (!forceConflict && !(conflictRate > 0 && random() < conflictRate)) return undefined;

    // The first 30-minute slot of the requested range that nobody holds
    // (including the booking being edited, so the data never overlaps).
    const bookings = store.list(input.date);
    const end = toMinutes(input.end);
    for (let m = toMinutes(input.start); m + SLOT_STEP <= end; m += SLOT_STEP) {
      const slot = { date: input.date, start: toTime(m), end: toTime(m + SLOT_STEP) };
      if (findConflict(bookings, slot)) continue;

      if (forceConflict) settings.update({ forceConflict: false }); // one-shot
      const stolen = store.insert({ ...slot, title: ANOTHER_USER_TITLE });
      const errors = validateBooking(input, { bookings: [stolen], now: now(), excludeId });
      return ruleViolation(errors);
    }
    return undefined; // e.g. shrinking a booking inside its own time: nothing to steal
  }

  return [
    http.get(bookingsUrl, async ({ request }) => {
      const failure = await simulateNetwork();
      if (failure) return failure;

      const date = new URL(request.url).searchParams.get('date') ?? '';
      if (!isValidDateString(date)) {
        return errorResponse(400, {
          code: 'VALIDATION',
          message: 'Параметр date обязателен (YYYY-MM-DD)',
          details: [{ field: 'date', message: 'Некорректная дата' }],
        });
      }
      return HttpResponse.json(store.list(date));
    }),

    http.post(bookingsUrl, async ({ request }) => {
      const failure = await simulateNetwork();
      if (failure) return failure;

      const parsed = bookingInputSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) return invalidBody(parsed.error);
      const input = parsed.data;

      const errors = validateBooking(input, { bookings: store.list(input.date), now: now() });
      if (errors.length > 0) return ruleViolation(errors);

      const race = simulateRaceConflict(input);
      if (race) return race;

      return HttpResponse.json(store.insert(input), { status: 201 });
    }),

    http.patch<{ id: string }>(`${bookingsUrl}/:id`, async ({ request, params }) => {
      const failure = await simulateNetwork();
      if (failure) return failure;

      const existing = store.get(params.id);
      if (!existing) return notFound();
      if (isReadOnly(existing, now())) return readOnly();

      const raw = await readJsonBody(request);
      const parsed = bookingPatchSchema.safeParse(raw);
      if (!parsed.success) return invalidBody(parsed.error);

      const { title, ...times } = parsed.data;
      const definedTimes = Object.fromEntries(
        Object.entries(times).filter(([, value]) => value !== undefined)
      );
      const next: Booking = { ...existing, ...definedTimes };
      // An explicit `title` in the body (even an empty one) replaces the old title.
      if (typeof raw === 'object' && raw !== null && 'title' in raw) next.title = title;

      const errors = validateBooking(next, {
        bookings: store.list(next.date),
        now: now(),
        excludeId: existing.id, // rule 7
      });
      if (errors.length > 0) return ruleViolation(errors);

      const race = simulateRaceConflict(next, existing.id);
      if (race) return race;

      return HttpResponse.json(store.replace(next));
    }),

    http.delete<{ id: string }>(`${bookingsUrl}/:id`, async ({ params }) => {
      const failure = await simulateNetwork();
      if (failure) return failure;

      const existing = store.get(params.id);
      if (!existing) return notFound();
      if (isReadOnly(existing, now())) return readOnly();

      store.remove(existing.id);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
