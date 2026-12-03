import { QueryClient } from '@tanstack/react-query';
import { isClientError } from '../api/types';

/** Retry once for network/5xx errors; never retry a 4xx (the same request fails again). */
export const shouldRetry = (failureCount: number, error: unknown) =>
  !isClientError(error) && failureCount < 1;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetry,
        // Refetch when the user returns to the tab: others may have booked meanwhile.
        refetchOnWindowFocus: true,
      },
      mutations: {
        // A write must not be repeated silently (it could double-book or hide a 409).
        retry: false,
      },
    },
  });
}
