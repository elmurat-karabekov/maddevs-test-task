import { findConflict, isInPast, isPastDate } from './rules';
import { END_SLOTS, MAX_DURATION, MIN_DURATION, START_SLOTS, toMinutes, toTime } from './time';
import type { Booking, DateString, Minutes, Now, TimeString } from './types';

/** One choice in a start/end picker (or a slot on the timeline). */
export interface TimeOption {
  value: TimeString;
  minutes: Minutes;
  disabled: boolean;
  /** Why the option is disabled; shown as a hint / accessible description. */
  reason?: string;
}

export interface OptionsContext {
  date: DateString;
  bookings: readonly Booking[];
  now: Now;
  /** Id of the booking being edited: its own time stays selectable (rule 7). */
  excludeId?: string;
}

const REASON_PAST_DATE = 'Прошедшая дата';
const REASON_PAST_TIME = 'Время уже прошло';
const REASON_OCCUPIED = 'Занято';

/**
 * All start times of the day (09:00–17:30).
 * A start is available if it isn't in the past and at least the minimal booking fits after it.
 */
export function getStartOptions(ctx: OptionsContext): TimeOption[] {
  const pastDate = isPastDate(ctx.date, ctx.now);

  return START_SLOTS.map((start): TimeOption => {
    const value = toTime(start);
    let reason: string | undefined;

    if (pastDate) {
      reason = REASON_PAST_DATE;
    } else if (isInPast(ctx.date, start, ctx.now)) {
      reason = REASON_PAST_TIME;
    } else {
      const minimal = { date: ctx.date, start: value, end: toTime(start + MIN_DURATION) };
      if (findConflict(ctx.bookings, minimal, ctx.excludeId)) reason = REASON_OCCUPIED;
    }

    return { value, minutes: start, disabled: reason !== undefined, ...(reason && { reason }) };
  });
}

/**
 * End times for a given start: from `start + 30` to `start + 2h` (capped at 18:00).
 * An end is disabled when the resulting range would overlap another booking,
 * so effectively the list is cut at the next booking's start.
 * Returns `[]` when `start` isn't a valid start slot.
 */
export function getEndOptions(start: TimeString, ctx: OptionsContext): TimeOption[] {
  if (!START_SLOTS.some((s) => toTime(s) === start)) return [];
  const startMinutes = toMinutes(start);

  return END_SLOTS.filter(
    (end) => end - startMinutes >= MIN_DURATION && end - startMinutes <= MAX_DURATION
  ).map((end): TimeOption => {
    const value = toTime(end);
    const conflict = findConflict(
      ctx.bookings,
      { date: ctx.date, start, end: value },
      ctx.excludeId
    );
    return {
      value,
      minutes: end,
      disabled: conflict !== undefined,
      ...(conflict && { reason: `Пересекается с бронью ${conflict.start}–${conflict.end}` }),
    };
  });
}

/**
 * Keeps `currentEnd` if it is still a valid choice for `start`; otherwise falls back
 * to the first available end. Used to re-clamp the end when the start changes.
 * Returns `''` when there is no valid end.
 */
export function pickEnd(
  start: TimeString,
  currentEnd: TimeString,
  ctx: OptionsContext
): TimeString {
  const options = getEndOptions(start, ctx).filter((o) => !o.disabled);
  if (options.some((o) => o.value === currentEnd)) return currentEnd;
  return options[0]?.value ?? '';
}
