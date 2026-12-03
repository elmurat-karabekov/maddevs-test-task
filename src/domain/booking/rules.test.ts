import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findConflict,
  isInPast,
  isOnGrid,
  isReadOnly,
  isStartBeforeEnd,
  isValidDuration,
  isWithinWorkday,
  overlaps,
  toRange,
  validateBooking,
  type BookingErrorCode,
  type ValidationContext,
} from './rules';
import { toMinutes, toNow } from './time';
import { booking, nowAt, TODAY, TOMORROW, YESTERDAY } from './testUtils';

const r = (start: string, end: string) => toRange({ start, end });

describe('rule 1: within the workday', () => {
  it.each([
    ['09:00', '09:30', true],
    ['17:30', '18:00', true],
    ['09:00', '18:00', true],
    ['08:30', '09:30', false],
    ['17:30', '18:30', false],
  ])('%s–%s → %s', (start, end, expected) => {
    expect(isWithinWorkday(r(start, end))).toBe(expected);
  });
});

describe('rule 2: start < end', () => {
  it.each([
    ['10:00', '10:30', true],
    ['10:00', '10:00', false],
    ['11:00', '10:00', false],
  ])('%s–%s → %s', (start, end, expected) => {
    expect(isStartBeforeEnd(r(start, end))).toBe(expected);
  });
});

describe('rules 3–4: duration between 30 min and 2 h', () => {
  it.each([
    ['10:00', '10:30', true], // exactly 30
    ['10:00', '12:00', true], // exactly 120
    ['10:00', '10:00', false],
    ['10:00', '10:15', false],
    ['10:00', '12:30', false], // 150
  ])('%s–%s → %s', (start, end, expected) => {
    expect(isValidDuration(r(start, end))).toBe(expected);
  });
});

describe('A1: 30-minute grid', () => {
  it.each([
    ['10:00', '10:30', true],
    ['10:15', '11:00', false],
    ['10:00', '10:45', false],
  ])('%s–%s → %s', (start, end, expected) => {
    expect(isOnGrid(r(start, end))).toBe(expected);
  });
});

describe('rule 5: overlap', () => {
  it.each([
    ['10:00', '11:00', '11:00', '12:00', false], // touching after
    ['11:00', '12:00', '10:00', '11:00', false], // touching before
    ['10:00', '11:00', '10:30', '11:30', true], // partial
    ['10:00', '12:00', '10:30', '11:00', true], // contains
    ['10:30', '11:00', '10:00', '12:00', true], // inside
    ['10:00', '11:00', '10:00', '11:00', true], // identical
    ['09:00', '10:00', '12:00', '13:00', false], // apart
  ])('%s–%s vs %s–%s → %s', (aStart, aEnd, bStart, bEnd, expected) => {
    expect(overlaps(r(aStart, aEnd), r(bStart, bEnd))).toBe(expected);
  });
});

describe('rule 6: past', () => {
  const now = nowAt('10:10');

  it.each([
    [YESTERDAY, '17:30', true],
    [TODAY, '10:00', true],
    [TODAY, '10:10', false], // exactly now is not the past
    [TODAY, '10:30', false],
    [TOMORROW, '09:00', false],
  ])('%s %s → %s', (date, time, expected) => {
    expect(isInPast(date, toMinutes(time), now)).toBe(expected);
  });

  it('A3: a booking that already started is read-only', () => {
    expect(isReadOnly({ date: TODAY, start: '10:00' }, now)).toBe(true);
    expect(isReadOnly({ date: TODAY, start: '10:30' }, now)).toBe(false);
    expect(isReadOnly({ date: YESTERDAY, start: '17:00' }, now)).toBe(true);
  });
});

describe('rules 5 + 7: findConflict', () => {
  const morning = booking('10:00', '11:00');
  const noon = booking('12:00', '13:00');
  const otherDay = booking('10:00', '11:00', { date: TODAY });
  const bookings = [morning, noon, otherDay];

  it('returns the overlapping booking', () => {
    expect(findConflict(bookings, { date: TOMORROW, start: '10:30', end: '11:30' })).toBe(morning);
  });

  it('ignores touching bookings', () => {
    expect(
      findConflict(bookings, { date: TOMORROW, start: '11:00', end: '12:00' })
    ).toBeUndefined();
  });

  it('ignores bookings on other dates', () => {
    expect(
      findConflict([otherDay], { date: TOMORROW, start: '10:00', end: '11:00' })
    ).toBeUndefined();
  });

  it('rule 7: an unchanged booking does not conflict with itself', () => {
    expect(findConflict(bookings, morning, morning.id)).toBeUndefined();
  });

  it('rule 7: moving a booking within its own time does not conflict with itself', () => {
    expect(
      findConflict(bookings, { date: TOMORROW, start: '10:30', end: '11:30' }, morning.id)
    ).toBeUndefined();
  });

  it('rule 7: editing a booking into a neighbour still conflicts', () => {
    expect(
      findConflict(bookings, { date: TOMORROW, start: '10:00', end: '12:30' }, morning.id)
    ).toBe(noon);
  });
});

describe('validateBooking', () => {
  const existing = booking('10:00', '11:00', { title: 'Планёрка' });
  const ctx: ValidationContext = { bookings: [existing], now: nowAt('10:10') };
  const codes = (input: { date: string; start: string; end: string }, c = ctx) =>
    validateBooking(input, c).map((e) => e.code);

  it.each<[string, string, string, BookingErrorCode[]]>([
    [TOMORROW, '11:00', '12:00', []],
    [TOMORROW, '17:30', '18:00', []],
    [TOMORROW, '09:00', '11:00', ['CONFLICT']],
    [TOMORROW, '08:30', '09:30', ['OUTSIDE_WORKDAY']],
    [TOMORROW, '17:30', '18:30', ['OUTSIDE_WORKDAY']],
    [TOMORROW, '12:00', '12:00', ['START_NOT_BEFORE_END']],
    [TOMORROW, '13:00', '12:00', ['START_NOT_BEFORE_END']],
    [TOMORROW, '12:00', '14:30', ['TOO_LONG']],
    [TOMORROW, '12:15', '13:00', ['OFF_GRID']],
    [TOMORROW, '12:00', '12:15', ['TOO_SHORT', 'OFF_GRID']],
    [TODAY, '10:00', '10:30', ['PAST_TIME']],
    [TODAY, '10:30', '11:00', []],
    [YESTERDAY, '12:00', '13:00', ['PAST_DATE']],
    ['2026-02-30', '12:00', '13:00', ['INVALID_DATE']],
    [TOMORROW, '9:00', '25:00', ['INVALID_TIME', 'INVALID_TIME']],
  ])('%s %s–%s → %j', (date, start, end, expected) => {
    expect(codes({ date, start, end })).toEqual(expected);
  });

  it('puts each error on the right field', () => {
    const errors = validateBooking({ date: TOMORROW, start: '08:00', end: '08:30' }, ctx);
    expect(errors.map((e) => [e.code, e.field])).toEqual([
      ['OUTSIDE_WORKDAY', 'start'],
      ['OUTSIDE_WORKDAY', 'end'],
    ]);
  });

  it('returns the conflicting booking with a readable message', () => {
    const [error] = validateBooking({ date: TOMORROW, start: '10:30', end: '11:30' }, ctx);
    expect(error).toMatchObject({
      code: 'CONFLICT',
      conflictingBooking: existing,
      message: 'Время пересекается с бронью 10:00–11:00 «Планёрка»',
    });
  });

  it('rule 7: an unchanged booking validates when it is excluded', () => {
    expect(codes(existing, { ...ctx, excludeId: existing.id })).toEqual([]);
  });

  describe('with a frozen clock', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('17:30 is bookable at 17:29 but not at 17:31', () => {
      vi.useFakeTimers();
      const input = { date: TODAY, start: '17:30', end: '18:00' };

      vi.setSystemTime(new Date(2026, 11, 3, 17, 29));
      expect(codes(input, { bookings: [], now: toNow(new Date()) })).toEqual([]);

      vi.setSystemTime(new Date(2026, 11, 3, 17, 31));
      expect(codes(input, { bookings: [], now: toNow(new Date()) })).toEqual(['PAST_TIME']);
    });
  });
});
