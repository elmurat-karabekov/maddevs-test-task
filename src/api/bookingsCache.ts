import { toMinutes, type Booking } from '../domain/booking';

/** Pure helpers to update a cached day list right after a successful mutation. */

const byStart = (a: Booking, b: Booking) => toMinutes(a.start) - toMinutes(b.start);

/** Replaces the booking with the same id (or adds it) and keeps the list sorted. */
export function upsertBooking(list: readonly Booking[] | undefined, booking: Booking): Booking[] {
  return [...(list ?? []).filter((b) => b.id !== booking.id), booking].sort(byStart);
}

export function removeBooking(
  list: readonly Booking[] | undefined,
  id: string
): Booking[] | undefined {
  return list?.filter((b) => b.id !== id);
}
