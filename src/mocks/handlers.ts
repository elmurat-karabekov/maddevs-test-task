import { http, HttpResponse, type RequestHandler } from 'msw';

/**
 * Mock API handlers. Paths are absolute (`/api/...`) so they resolve the same way
 * locally and under the GitHub Pages sub-path.
 *
 * TODO(phase 2): bookings CRUD.
 */
export const handlers: RequestHandler[] = [
  http.get('/api/health', () => HttpResponse.json({ status: 'ok' })),
];
