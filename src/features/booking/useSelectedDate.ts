import { useCallback, useState } from 'react';
import { isValidDateString, type DateString } from '../../domain/booking';

const PARAM = 'date';

function readFromUrl(fallback: DateString): DateString {
  const value = new URLSearchParams(window.location.search).get(PARAM);
  return value && isValidDateString(value) ? value : fallback;
}

/**
 * The selected date, kept in `?date=YYYY-MM-DD` so a link or reload opens the same day.
 * An invalid or missing value falls back to `fallback` (today).
 */
export function useSelectedDate(fallback: DateString) {
  const [date, setDateState] = useState(() => readFromUrl(fallback));

  const setDate = useCallback((next: DateString) => {
    setDateState(next);
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, next);
    window.history.replaceState(window.history.state, '', url);
  }, []);

  return [date, setDate] as const;
}
