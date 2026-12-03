// @vitest-environment jsdom
/**
 * Integration test of the booking UI: real components, hooks, HTTP client and mock
 * handlers (msw/node). Covers the flows the task cares about, rule 8 first.
 */
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import 'dayjs/locale/ru';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHttpBookingsApi } from '../../api/bookingsApi';
import { BookingsApiContext } from '../../api/queries';
import { SnackbarProvider } from '../../app/snackbar/SnackbarProvider';
import { toNow, type Booking } from '../../domain/booking';
import { createDevSettingsStore, type DevSettingsStore } from '../../mocks/devSettings';
import { ANOTHER_USER_TITLE, createHandlers } from '../../mocks/handlers';
import { createMemoryStorage } from '../../mocks/storage';
import { createBookingStore, type BookingStore } from '../../mocks/store';
import { BookingPage } from './BookingPage';

// jsdom gaps used by MUI / the page.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList;
Element.prototype.scrollIntoView ??= () => undefined;

const DATE = '2099-01-15'; // far future: nothing is "past" regardless of the real clock
const seed = (): Booking[] => [
  { id: 'morning', date: DATE, start: '10:00', end: '11:00', title: 'Планёрка' },
];

const server = setupServer();
let store: BookingStore;
let settings: DevSettingsStore;

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

beforeEach(() => {
  const storage = createMemoryStorage();
  store = createBookingStore({ storage, seed });
  settings = createDevSettingsStore(storage);
  settings.update({ latency: 'none' });
  server.use(
    ...createHandlers({
      store,
      settings,
      now: () => toNow(new Date()),
      bookingsUrl: `${window.location.origin}/api/bookings`,
    })
  );
  window.history.replaceState(null, '', `/?date=${DATE}`);
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = createHttpBookingsApi({ baseUrl: `${window.location.origin}/api` });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <BookingsApiContext value={api}>
        <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="ru">
          <SnackbarProvider>
            <BookingPage />
          </SnackbarProvider>
        </LocalizationProvider>
      </BookingsApiContext>
    </QueryClientProvider>
  );
  return user;
}

const startSelect = () => screen.getByRole('combobox', { name: /Начало/ });
const endSelect = () => screen.getByRole('combobox', { name: /Окончание/ });
const titleInput = () => screen.getByRole('textbox', { name: /Название/ });
const bookingBlocks = () =>
  screen.queryAllByRole('button', { name: /^Бронь / }).map((el) => el.getAttribute('aria-label'));

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  select: HTMLElement,
  value: string
) {
  await user.click(select);
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${value}`) }));
}

describe('BookingPage', () => {
  it('shows a skeleton, then the bookings of the date from the URL', async () => {
    renderPage();
    expect(screen.getByLabelText('Загрузка броней')).toBeTruthy();
    expect(
      await screen.findByRole('button', { name: /^Бронь 10:00–11:00, Планёрка/ })
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: /15 января 2099/ })).toBeTruthy();
  });

  it('creates a booking from a free slot', async () => {
    const user = renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Свободно 14:00–14:30. Создать бронь' })
    );

    expect(startSelect().textContent).toContain('14:00');
    expect(endSelect().textContent).toContain('14:30');
    await choose(user, endSelect(), '15:00');
    await user.type(titleInput(), 'Синк');
    await user.click(screen.getByRole('button', { name: 'Забронировать' }));

    expect(await screen.findByText('Бронь создана')).toBeTruthy();
    expect(bookingBlocks()).toContain('Бронь 14:00–15:00, Синк. Изменить');
    expect(store.list(DATE)).toHaveLength(2);
  });

  it('disables occupied options and cuts end options at the next booking', async () => {
    const user = renderPage();
    await screen.findByRole('button', { name: /^Бронь 10:00/ });

    await user.click(startSelect());
    const occupied = screen.getByRole('option', { name: /^10:00/ });
    expect(occupied.getAttribute('aria-disabled')).toBe('true');
    expect(occupied.textContent).toContain('Занято');
    await user.click(screen.getByRole('option', { name: /^09:00/ }));

    await user.click(endSelect());
    const enabledEnds = screen
      .getAllByRole('option')
      .filter((o) => o.getAttribute('aria-disabled') !== 'true')
      .map((o) => o.textContent.slice(0, 5));
    expect(enabledEnds).toEqual(['09:30', '10:00']); // touching 10:00 is allowed
  });

  it('rule 8: on 409 shows a message, refreshes the list and keeps the input', async () => {
    const user = renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Свободно 14:00–14:30. Создать бронь' })
    );
    await choose(user, endSelect(), '15:00');
    await user.type(titleInput(), 'Ретро');

    settings.update({ forceConflict: true }); // "another user" will be faster
    await user.click(screen.getByRole('button', { name: 'Забронировать' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Это время только что заняли');
    expect(alert.textContent).toContain('Список броней обновлён');
    // the list already shows the booking that took the time
    expect(bookingBlocks()).toContain(`Бронь 14:00–14:30, ${ANOTHER_USER_TITLE}. Изменить`);
    // nothing the user entered is lost
    expect(startSelect().textContent).toContain('14:00');
    expect(endSelect().textContent).toContain('15:00');
    expect((titleInput() as HTMLInputElement).value).toBe('Ретро');

    // the user picks another time and succeeds
    await choose(user, startSelect(), '15:00');
    await user.click(screen.getByRole('button', { name: 'Забронировать' }));
    expect(await screen.findByText('Бронь создана')).toBeTruthy();
    expect(bookingBlocks()).toContain('Бронь 15:00–15:30, Ретро. Изменить');
  });

  it('edits a booking (rule 7: saving it unchanged is fine) and clears its title', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: /^Бронь 10:00–11:00, Планёрка/ }));
    expect(screen.getByRole('heading', { name: 'Редактирование брони' })).toBeTruthy();

    await user.clear(titleInput());
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Изменения сохранены')).toBeTruthy();
    expect(store.get('morning')?.title).toBeUndefined();
  });

  it('deletes a booking after confirmation', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: /^Бронь 10:00/ }));
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    const dialog = await screen.findByRole('dialog', { name: 'Удалить бронь?' });
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await screen.findByText('Бронь удалена')).toBeTruthy();
    expect(store.get('morning')).toBeUndefined();
    expect(await screen.findByText(/броней пока нет/)).toBeTruthy(); // empty state
  });

  it('edit of a booking deleted elsewhere: explains and returns to create mode', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: /^Бронь 10:00/ }));
    store.remove('morning'); // someone else deleted it

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/Бронь не найдена/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Новая бронь' })).toBeTruthy();
    await waitFor(() => expect(bookingBlocks()).toEqual([]));
  });

  it('server error: keeps the input on submit failure', async () => {
    const user = renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Свободно 14:00–14:30. Создать бронь' })
    );
    settings.update({ serverError: true });
    await user.click(screen.getByRole('button', { name: 'Забронировать' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Не удалось сохранить');
    expect(startSelect().textContent).toContain('14:00');
  });

  it('load error: shows the error state and recovers on retry', async () => {
    settings.update({ serverError: true });
    const user = renderPage();
    expect(await screen.findByText('Не удалось загрузить брони')).toBeTruthy();

    settings.update({ serverError: false });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('button', { name: /^Бронь 10:00/ })).toBeTruthy();
  });

  it('empty date: the call to action pre-fills the first free slot', async () => {
    store.remove('morning');
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Создать бронь' }));
    expect(startSelect().textContent).toContain('09:00');
    expect(endSelect().textContent).toContain('09:30');
  });

  it('past date is read-only', async () => {
    window.history.replaceState(null, '', '/?date=2000-01-10');
    renderPage();
    expect(await screen.findByText(/Прошедшая дата — только просмотр/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Забронировать' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Свободно/ })).toHaveLength(0);
  });
});
