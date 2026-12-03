import dayjs from 'dayjs';
import type { Booking, DateString } from '../../domain/booking';

/** «3 декабря 2026, четверг» */
export const formatDateLong = (date: DateString) =>
  dayjs(date).locale('ru').format('D MMMM YYYY, dddd');

/** «Бронь 10:00–11:00, Планёрка» — for screen readers and messages. */
export const describeBooking = (b: Pick<Booking, 'start' | 'end' | 'title'>) =>
  `Бронь ${b.start}–${b.end}${b.title ? `, ${b.title}` : ''}`;

export const addDays = (date: DateString, days: number): DateString =>
  dayjs(date).add(days, 'day').format('YYYY-MM-DD');
