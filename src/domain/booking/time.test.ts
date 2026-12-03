import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  END_SLOTS,
  isValidDateString,
  isValidTimeString,
  roundUpToSlot,
  START_SLOTS,
  toMinutes,
  toNow,
  toTime,
} from './time';

describe('toMinutes / toTime', () => {
  it.each([
    ['00:00', 0],
    ['09:00', 540],
    ['10:30', 630],
    ['18:00', 1080],
    ['23:59', 1439],
  ])('%s ⇄ %i', (time, minutes) => {
    expect(toMinutes(time)).toBe(minutes);
    expect(toTime(minutes)).toBe(time);
  });

  it('throws on malformed time', () => {
    expect(() => toMinutes('9:00')).toThrow();
  });
});

describe('isValidTimeString', () => {
  it.each(['09:00', '00:00', '23:59'])('accepts %s', (v) =>
    expect(isValidTimeString(v)).toBe(true)
  );
  it.each(['9:00', '24:00', '12:60', '12:00:00', '', 'abc'])('rejects "%s"', (v) =>
    expect(isValidTimeString(v)).toBe(false)
  );
});

describe('isValidDateString', () => {
  it.each(['2026-12-03', '2028-02-29'])('accepts %s', (v) =>
    expect(isValidDateString(v)).toBe(true)
  );
  it.each(['2026-02-30', '2027-02-29', '2026-13-01', '2026-1-01', '03.12.2026', ''])(
    'rejects "%s"',
    (v) => expect(isValidDateString(v)).toBe(false)
  );
});

describe('roundUpToSlot', () => {
  it.each([
    [600, 600],
    [601, 630],
    [610, 630],
    [629.5, 630],
    [630, 630],
  ])('%d → %d', (input, expected) => expect(roundUpToSlot(input)).toBe(expected));
});

describe('slots', () => {
  it('starts run 09:00–17:30 and ends run 09:30–18:00 with a 30-minute step', () => {
    expect(START_SLOTS.map(toTime)).toHaveLength(18);
    expect(toTime(START_SLOTS[0] ?? -1)).toBe('09:00');
    expect(toTime(START_SLOTS.at(-1) ?? -1)).toBe('17:30');
    expect(toTime(END_SLOTS[0] ?? -1)).toBe('09:30');
    expect(toTime(END_SLOTS.at(-1) ?? -1)).toBe('18:00');
  });
});

describe('toNow', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the local date and fractional minutes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 10, 0, 30));
    expect(toNow(new Date())).toEqual({ date: '2026-12-03', minutes: 600.5 });
  });
});
