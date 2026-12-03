import { describe, expect, it } from 'vitest';
import { bookingInputSchema, bookingPatchSchema, createBookingFormSchema } from './schema';
import { booking, nowAt, TODAY, TOMORROW } from './testUtils';

describe('bookingInputSchema', () => {
  it('trims the title and turns an empty title into undefined', () => {
    const base = { date: TOMORROW, start: '10:00', end: '11:00' };
    expect(bookingInputSchema.parse({ ...base, title: '  Планёрка  ' }).title).toBe('Планёрка');
    expect(bookingInputSchema.parse({ ...base, title: '   ' }).title).toBeUndefined();
    expect(bookingInputSchema.parse(base).title).toBeUndefined();
  });

  it('rejects a title longer than 100 characters', () => {
    const result = bookingInputSchema.safeParse({
      date: TOMORROW,
      start: '10:00',
      end: '11:00',
      title: 'x'.repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it('reports empty times as "required"', () => {
    const result = bookingInputSchema.safeParse({ date: TOMORROW, start: '', end: '' });
    expect(result.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ['start', 'Выберите время начала'],
      ['end', 'Выберите время окончания'],
    ]);
  });

  it('patch schema accepts a subset of fields', () => {
    expect(bookingPatchSchema.parse({ end: '12:00' })).toEqual({ end: '12:00' });
  });
});

describe('createBookingFormSchema', () => {
  const existing = booking('10:00', '11:00');
  const schema = createBookingFormSchema({ bookings: [existing], now: nowAt('10:10') });

  it('accepts a valid booking', () => {
    expect(schema.safeParse({ date: TOMORROW, start: '11:00', end: '12:00' }).success).toBe(true);
  });

  it('maps business-rule errors to form fields', () => {
    const result = schema.safeParse({ date: TOMORROW, start: '10:30', end: '13:00' });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(['end', 'start']); // TOO_LONG, CONFLICT
  });

  it('rejects past time today', () => {
    const result = schema.safeParse({ date: TODAY, start: '09:30', end: '10:00' });
    expect(result.error?.issues[0]?.message).toBe('Нельзя бронировать прошедшее время');
  });
});

describe('createBookingFormSchema with malformed input', () => {
  it('reports each format error once', () => {
    const schema = createBookingFormSchema({ bookings: [], now: nowAt('10:10') });
    const result = schema.safeParse({ date: TOMORROW, start: '', end: '11:00' });
    expect(result.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ['start', 'Выберите время начала'],
    ]);
  });
});
