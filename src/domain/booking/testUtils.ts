import type { Booking, Now } from './types';

export const TODAY = '2026-12-03';
export const YESTERDAY = '2026-12-02';
export const TOMORROW = '2026-12-04';

/** Builds a `Now` for today at `HH:mm`. */
export const nowAt = (time: string, date = TODAY): Now => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return { date, minutes: h * 60 + m };
};

let seq = 0;
export const booking = (start: string, end: string, extra: Partial<Booking> = {}): Booking => ({
  id: `b${++seq}`,
  date: TOMORROW,
  start,
  end,
  ...extra,
});
