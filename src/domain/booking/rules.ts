import {
  isValidDateString,
  isValidTimeString,
  MAX_DURATION,
  MIN_DURATION,
  SLOT_STEP,
  toMinutes,
  toTime,
  WORKDAY_END,
  WORKDAY_START,
} from './time';
import type { Booking, BookingInput, DateString, Minutes, Now, TimeRange } from './types';

// ---------------------------------------------------------------------------
// Single rules: small pure predicates, one per business rule.
// ---------------------------------------------------------------------------

export function toRange(slot: { start: string; end: string }): TimeRange {
  return { start: toMinutes(slot.start), end: toMinutes(slot.end) };
}

/** Rule 1: both ends lie within 09:00–18:00. */
export function isWithinWorkday({ start, end }: TimeRange): boolean {
  return start >= WORKDAY_START && end <= WORKDAY_END;
}

/** Rule 2. */
export function isStartBeforeEnd({ start, end }: TimeRange): boolean {
  return start < end;
}

/** Rules 3–4: 30 min ≤ duration ≤ 2 h. */
export function isValidDuration({ start, end }: TimeRange): boolean {
  const duration = end - start;
  return duration >= MIN_DURATION && duration <= MAX_DURATION;
}

/** Assumption A1: times sit on the 30-minute grid. */
export function isOnGrid({ start, end }: TimeRange): boolean {
  return start % SLOT_STEP === 0 && end % SLOT_STEP === 0;
}

/**
 * Rule 5: half-open intervals overlap.
 * Touching bounds (10:00–11:00 and 11:00–12:00) is not an overlap.
 */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

export function isPastDate(date: DateString, now: Now): boolean {
  return date < now.date; // YYYY-MM-DD compares correctly as a string
}

/**
 * Rule 6: a moment is in the past if its date is before today,
 * or it is today and the time is before now.
 */
export function isInPast(date: DateString, time: Minutes, now: Now): boolean {
  return isPastDate(date, now) || (date === now.date && time < now.minutes);
}

/** Assumption A3: a booking that has already started can't be edited or deleted. */
export function isReadOnly(booking: Pick<Booking, 'date' | 'start'>, now: Now): boolean {
  return isInPast(booking.date, toMinutes(booking.start), now);
}

/**
 * Rules 5 + 7: returns the first booking on the same date overlapping `candidate`.
 * `excludeId` skips the booking being edited, so it never conflicts with itself.
 */
export function findConflict(
  bookings: readonly Booking[],
  candidate: Pick<Booking, 'date' | 'start' | 'end'>,
  excludeId?: string
): Booking | undefined {
  const range = toRange(candidate);
  return bookings.find(
    (b) => b.id !== excludeId && b.date === candidate.date && overlaps(range, toRange(b))
  );
}

// ---------------------------------------------------------------------------
// Aggregate validation: shared by the form schema and the mock server.
// ---------------------------------------------------------------------------

export type BookingErrorCode =
  | 'INVALID_DATE'
  | 'INVALID_TIME'
  | 'OUTSIDE_WORKDAY'
  | 'START_NOT_BEFORE_END'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'OFF_GRID'
  | 'PAST_DATE'
  | 'PAST_TIME'
  | 'CONFLICT';

export interface BookingValidationError {
  code: BookingErrorCode;
  /** Field the error belongs to, so the form can show it next to the right control. */
  field: 'date' | 'start' | 'end';
  message: string;
  conflictingBooking?: Booking;
}

export interface ValidationContext {
  /** Existing bookings (any dates; only the candidate's date is considered). */
  bookings: readonly Booking[];
  now: Now;
  /** Id of the booking being edited (rule 7). */
  excludeId?: string;
}

const formatRange = (b: Pick<Booking, 'start' | 'end'>) => `${b.start}–${b.end}`;

/**
 * Checks every business rule and returns all violations (empty array = valid).
 * Format errors short-circuit, because the other rules can't be evaluated without valid times.
 */
export function validateBooking(
  input: Pick<BookingInput, 'date' | 'start' | 'end'>,
  ctx: ValidationContext
): BookingValidationError[] {
  const errors: BookingValidationError[] = [];
  const err = (
    code: BookingErrorCode,
    field: BookingValidationError['field'],
    message: string,
    conflictingBooking?: Booking
  ) => errors.push({ code, field, message, ...(conflictingBooking && { conflictingBooking }) });

  if (!isValidDateString(input.date)) err('INVALID_DATE', 'date', 'Некорректная дата');
  if (!isValidTimeString(input.start)) err('INVALID_TIME', 'start', 'Некорректное время начала');
  if (!isValidTimeString(input.end)) err('INVALID_TIME', 'end', 'Некорректное время окончания');
  if (errors.length > 0) return errors;

  const range = toRange(input);
  const workday = `${toTime(WORKDAY_START)}–${toTime(WORKDAY_END)}`;

  if (range.start < WORKDAY_START || range.start >= WORKDAY_END) {
    err('OUTSIDE_WORKDAY', 'start', `Начало должно быть в пределах рабочего дня (${workday})`);
  }
  if (range.end <= WORKDAY_START || range.end > WORKDAY_END) {
    err('OUTSIDE_WORKDAY', 'end', `Окончание должно быть в пределах рабочего дня (${workday})`);
  }

  if (!isStartBeforeEnd(range)) {
    err('START_NOT_BEFORE_END', 'end', 'Окончание должно быть позже начала');
  } else if (range.end - range.start < MIN_DURATION) {
    err('TOO_SHORT', 'end', `Минимальная длительность — ${MIN_DURATION} минут`);
  } else if (range.end - range.start > MAX_DURATION) {
    err('TOO_LONG', 'end', `Максимальная длительность — ${MAX_DURATION / 60} часа`);
  }

  if (range.start % SLOT_STEP !== 0) {
    err('OFF_GRID', 'start', `Время должно быть кратно ${SLOT_STEP} минутам`);
  }
  if (range.end % SLOT_STEP !== 0) {
    err('OFF_GRID', 'end', `Время должно быть кратно ${SLOT_STEP} минутам`);
  }

  if (isPastDate(input.date, ctx.now)) {
    err('PAST_DATE', 'date', 'Нельзя бронировать на прошедшую дату');
  } else if (isInPast(input.date, range.start, ctx.now)) {
    err('PAST_TIME', 'start', 'Нельзя бронировать прошедшее время');
  }

  const conflict = findConflict(ctx.bookings, input, ctx.excludeId);
  if (conflict) {
    const title = conflict.title ? ` «${conflict.title}»` : '';
    err(
      'CONFLICT',
      'start',
      `Время пересекается с бронью ${formatRange(conflict)}${title}`,
      conflict
    );
  }

  return errors;
}
