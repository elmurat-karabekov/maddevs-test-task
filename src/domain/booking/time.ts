import type { DateString, Minutes, Now, TimeString } from './types';

export const WORKDAY_START: Minutes = 9 * 60; // 09:00
export const WORKDAY_END: Minutes = 18 * 60; // 18:00
export const SLOT_STEP: Minutes = 30;
export const MIN_DURATION: Minutes = 30;
export const MAX_DURATION: Minutes = 120;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidTimeString(value: string): value is TimeString {
  return TIME_RE.test(value);
}

/** Checks both the format and that the date exists (rejects `2026-02-30`). */
export function isValidDateString(value: string): value is DateString {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** `"10:30"` → `630`. Throws on malformed input: callers validate first. */
export function toMinutes(time: TimeString): Minutes {
  const match = TIME_RE.exec(time);
  if (!match) throw new Error(`Invalid time string: "${time}"`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** `630` → `"10:30"`. */
export function toTime(minutes: Minutes): TimeString {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function roundUpToSlot(minutes: Minutes): Minutes {
  return Math.ceil(minutes / SLOT_STEP) * SLOT_STEP;
}

function range(from: Minutes, to: Minutes, step: Minutes): Minutes[] {
  const result: Minutes[] = [];
  for (let m = from; m <= to; m += step) result.push(m);
  return result;
}

/** Possible start times: 09:00, 09:30, …, 17:30. */
export const START_SLOTS: readonly Minutes[] = range(
  WORKDAY_START,
  WORKDAY_END - MIN_DURATION,
  SLOT_STEP
);

/** Possible end times: 09:30, 10:00, …, 18:00. */
export const END_SLOTS: readonly Minutes[] = range(
  WORKDAY_START + MIN_DURATION,
  WORKDAY_END,
  SLOT_STEP
);

/** Local calendar date of a `Date` as `YYYY-MM-DD`. */
export function toDateString(date: Date): DateString {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Converts a `Date` (the clock) into the domain's `Now`. The only place a `Date` enters the domain. */
export function toNow(date: Date): Now {
  return {
    date: toDateString(date),
    minutes:
      date.getHours() * 60 +
      date.getMinutes() +
      date.getSeconds() / 60 +
      date.getMilliseconds() / 60_000,
  };
}
