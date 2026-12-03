import { toDateString, type Booking, type DateString } from '../domain/booking';

function addDays(date: DateString, days: number): DateString {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return toDateString(new Date(y, m - 1, d + days));
}

/** Demo data relative to `today`, so the demo is never empty. */
export function createSeed(today: DateString): Booking[] {
  const tomorrow = addDays(today, 1);
  return [
    { id: 'seed-1', date: today, start: '10:00', end: '11:00', title: 'Планёрка' },
    { id: 'seed-2', date: today, start: '14:00', end: '15:30', title: 'Созвон с клиентом' },
    { id: 'seed-3', date: today, start: '16:30', end: '17:00' },
    { id: 'seed-4', date: tomorrow, start: '09:30', end: '10:30', title: 'Ревью дизайна' },
    { id: 'seed-5', date: tomorrow, start: '12:00', end: '14:00', title: 'Воркшоп' },
  ];
}
