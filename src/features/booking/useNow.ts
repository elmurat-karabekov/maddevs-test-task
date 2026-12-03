import { useEffect, useState } from 'react';
import { toNow, type Now } from '../../domain/booking';

/**
 * The current moment, refreshed periodically, so slots turn "past" while the page is open.
 * The only place in the UI that reads the clock.
 */
export function useNow(intervalMs = 30_000): Now {
  const [now, setNow] = useState(() => toNow(new Date()));

  useEffect(() => {
    const id = setInterval(() => setNow(toNow(new Date())), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
