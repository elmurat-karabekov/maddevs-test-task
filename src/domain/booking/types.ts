/** Calendar date in `YYYY-MM-DD` format (local time). */
export type DateString = string;

/** Wall-clock time in `HH:mm` format (24h). */
export type TimeString = string;

/** Minutes from midnight. Used for all time arithmetic inside the domain. */
export type Minutes = number;

export interface Booking {
  id: string;
  date: DateString;
  start: TimeString;
  end: TimeString;
  title?: string;
}

/** Payload for creating a booking. */
export type BookingInput = Omit<Booking, 'id'>;

/** Payload for PATCH: any subset of the editable fields. */
export type BookingPatch = Partial<BookingInput>;

/** Half-open time interval `[start, end)` in minutes. */
export interface TimeRange {
  start: Minutes;
  end: Minutes;
}

/**
 * The current moment, injected into every rule that depends on time.
 * Rules never read the clock themselves, which keeps them deterministic.
 */
export interface Now {
  date: DateString;
  /** Minutes from midnight, including the fractional part (seconds, ms). */
  minutes: Minutes;
}
