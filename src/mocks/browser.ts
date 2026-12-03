import { setupWorker } from 'msw/browser';
import { toNow } from '../domain/booking';
import { createDevSettingsStore } from './devSettings';
import { createHandlers } from './handlers';
import { createSeed } from './seed';
import { getBrowserStorage } from './storage';
import { createBookingStore } from './store';

const storage = getBrowserStorage();
const now = () => toNow(new Date());

/** Mock server state; the DevPanel uses these to change settings and reset data. */
export const devSettings = createDevSettingsStore(storage);
export const bookingStore = createBookingStore({
  storage,
  seed: () => createSeed(now().date),
});

export const worker = setupWorker(
  ...createHandlers({ store: bookingStore, settings: devSettings, now })
);
