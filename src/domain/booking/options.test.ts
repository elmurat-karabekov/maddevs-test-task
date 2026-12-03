import { describe, expect, it } from 'vitest';
import { getEndOptions, getStartOptions, pickEnd, type OptionsContext } from './options';
import { booking, nowAt, TODAY, TOMORROW, YESTERDAY } from './testUtils';

const enabled = (options: { value: string; disabled: boolean }[]) =>
  options.filter((o) => !o.disabled).map((o) => o.value);

const morning = booking('10:00', '11:00');
const noon = booking('12:00', '13:00');
const ctx: OptionsContext = { date: TOMORROW, bookings: [morning, noon], now: nowAt('10:10') };

describe('getStartOptions', () => {
  it('returns all 18 starts and disables occupied ones', () => {
    const options = getStartOptions(ctx);
    expect(options).toHaveLength(18);
    expect(options.filter((o) => o.disabled).map((o) => [o.value, o.reason])).toEqual([
      ['10:00', 'Занято'],
      ['10:30', 'Занято'],
      ['12:00', 'Занято'],
      ['12:30', 'Занято'],
    ]);
  });

  it('the end of a booking is a valid start (touching bounds)', () => {
    expect(enabled(getStartOptions(ctx))).toContain('11:00');
  });

  it('disables past slots today, rounding now up to the next slot', () => {
    const options = getStartOptions({ ...ctx, date: TODAY, bookings: [] });
    const firstFree = options.find((o) => !o.disabled);
    expect(firstFree?.value).toBe('10:30');
    expect(options.find((o) => o.value === '10:00')?.reason).toBe('Время уже прошло');
  });

  it('disables everything on a past date', () => {
    const options = getStartOptions({ ...ctx, date: YESTERDAY });
    expect(enabled(options)).toEqual([]);
    expect(options[0]?.reason).toBe('Прошедшая дата');
  });

  it('rule 7: the edited booking keeps its own slots available', () => {
    expect(enabled(getStartOptions({ ...ctx, excludeId: morning.id }))).toContain('10:00');
  });
});

describe('getEndOptions', () => {
  it('offers start+30 … start+2h', () => {
    expect(enabled(getEndOptions('14:00', ctx))).toEqual(['14:30', '15:00', '15:30', '16:00']);
  });

  it('is capped at 18:00', () => {
    expect(enabled(getEndOptions('17:00', ctx))).toEqual(['17:30', '18:00']);
  });

  it('stops at the next booking start (touching allowed)', () => {
    const options = getEndOptions('11:00', ctx);
    expect(enabled(options)).toEqual(['11:30', '12:00']);
    expect(options.find((o) => o.value === '12:30')?.reason).toBe(
      'Пересекается с бронью 12:00–13:00'
    );
  });

  it('rule 7: the edited booking can be extended over its own time', () => {
    expect(enabled(getEndOptions('10:00', { ...ctx, excludeId: morning.id }))).toEqual([
      '10:30',
      '11:00',
      '11:30',
      '12:00',
    ]);
  });

  it.each(['', '10:15', '18:00', 'abc'])('returns [] for an invalid start "%s"', (start) => {
    expect(getEndOptions(start, ctx)).toEqual([]);
  });
});

describe('pickEnd', () => {
  it('keeps the current end when it is still valid', () => {
    expect(pickEnd('14:00', '15:30', ctx)).toBe('15:30');
  });

  it('falls back to the first available end', () => {
    expect(pickEnd('11:00', '13:00', ctx)).toBe('11:30');
  });

  it('returns "" when nothing fits', () => {
    expect(pickEnd('10:00', '11:00', ctx)).toBe('');
  });
});
