# PLAN — Meeting-room booking interface

Task: `Тестовое задание Frontend developer.pdf`. Timebox: 4–6 h.

**Stack (already installed):** React 19 + Vite 8 + TypeScript 6, MUI 9 + MUI X DatePicker (dayjs adapter, `ru` locale), TanStack Query 5, React Hook Form + Zod 4, MSW 3 (in the browser, persisted to `localStorage`), Vitest 5, deployed to GitHub Pages.
UI text and README are in Russian. Code, comments and this plan are in English.

---

## 1. Key decisions

1. **One domain module of pure functions** (`src/domain/booking`) holds every business rule. The form validation, the time pickers' disabled options, and the MSW "server" all import it. Client and mock then never disagree, the rules can be unit-tested with no React, and the API/UI split the reviewers ask for is easy to see.
2. **Times are minutes from midnight internally.** `"HH:mm"` strings exist only at the edges: the API contract and the UI. Dates are `YYYY-MM-DD` strings. No `Date` objects in the domain, so no timezone traps.
3. **"Now" is always injected** (`now: Dayjs` / `nowMinutes`), never read inside rules. This makes the rules deterministic and testable.
4. **The network layer is replaceable.** UI → hooks (`api/queries.ts`) → `BookingsApi` interface → HTTP implementation (`fetch`). MSW only intercepts `fetch`. A real backend only needs `VITE_API_BASE_URL`.
5. **The 409 is a first-class flow**, not an edge case (rule 8). The server can return a conflict even when the UI thought the slot was free. The DevPanel can reproduce it on demand.

## 2. Assumptions (write them in the README; ask the reviewer early)

The task says "ask instead of guessing", so send these as questions right after setup and continue with the defaults below:

| #   | Question                                                          | Default assumption                                                                                                |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A1  | Time granularity?                                                 | 30-minute grid (09:00, 09:30, …). The server rejects off-grid times with `400`.                                   |
| A2  | What does "past" mean for today?                                  | A start before `now` is unavailable. The earliest start is `now` rounded **up** to the next slot (10:10 → 10:30). |
| A3  | Can a booking that already started or ended be edited or deleted? | No. Bookings with `start < now` (and every booking on a past date) are read-only. Past dates can be viewed only.  |
| A4  | Can an edit move a booking to another date?                       | No. The date is fixed in edit mode. To move it, delete it and create a new one. (Listed under "not done".)        |
| A5  | Timezone?                                                         | The user's local time. The mock server runs in the same browser, so client and server share one clock.            |
| A6  | Title?                                                            | Optional, trimmed, max 100 characters.                                                                            |
| A7  | Several rooms or users?                                           | One room, no authentication. "Another user" exists only inside the mock to simulate conflicts.                    |

## 3. Project structure

```
src/
  main.tsx                 // await enableMocking() → render
  app/
    App.tsx                // providers: Theme, Localization(ru), QueryClient, Snackbar
    queryClient.ts         // retry rules: no retry on 4xx; mutations retry: false
    theme.ts
  domain/booking/
    types.ts               // Booking, BookingInput, DateString, TimeString, Minutes
    time.ts                // toMinutes/toTime, WORKDAY, SLOT_STEP, slot lists, roundUpToSlot
    rules.ts               // isWithinWorkday, isStartBeforeEnd, isValidDuration, isOnGrid,
                           // overlaps, isInPast, isReadOnly, findConflict(bookings, input, excludeId)
                           // + validateBooking(input, ctx) → ValidationError[]  (used by server)
    options.ts             // getStartOptions / getEndOptions (disabled + reason) for pickers & timeline
    schema.ts              // Zod: bookingInputSchema (shape/format) + createBookingFormSchema(ctx)
    rules.test.ts
    options.test.ts
  env.d.ts                 // typed VITE_API_BASE_URL
  api/
    contract.ts            // wire contract shared with the mock: paths, ApiErrorBody
    bookingsCache.ts       // pure cache updates (upsert/remove, sorted)
    types.ts               // ApiError { status, code: ApiErrorCode | 'NETWORK' | 'UNKNOWN', message, conflictingBooking? }
    http.ts                // request<T>(): base URL, JSON, maps non-2xx/network → ApiError
    bookingsApi.ts         // interface BookingsApi + createHttpBookingsApi(baseUrl)
    queries.ts             // bookingKeys, useBookings(date), useCreate/Update/DeleteBooking
    http.test.ts
  mocks/
    browser.ts             // setupWorker(...handlers)
    enableMocking.ts       // worker.start({ serviceWorker: { url: BASE_URL + 'mockServiceWorker.js' }, onUnhandledRequest: 'bypass' })
    store.ts               // in-memory + localStorage, seed relative to today, reset()
    handlers.ts            // GET/POST/PATCH/DELETE, validates with domain, 400/404/409
    devSettings.ts         // delayMs, forceConflict, randomConflictRate, forceServerError (localStorage)
    handlers.test.ts       // msw/node setupServer + real fetch
  features/booking/
    BookingPage.tsx        // layout + date picker + state switch
    useSelectedDate.ts     // ?date= in URL, validated, defaults to today
    DayTimeline.tsx        // 09–18 axis, booking blocks, free-slot buttons
    BookingForm.tsx        // RHF + Zod, create/edit modes, 409/404 alerts
    DeleteDialog.tsx
    states/                // TimelineSkeleton, EmptyState, ErrorState (retry)
  features/dev/
    DevPanel.tsx           // mock toggles + "reset data"
```

## 4. Steps

Status: ☐ todo · ☑ done. Time is the estimate.

### Phase 0. Setup (≈0.3 h) — ☑ done (except the live check)

- ☑ Vite React-TS, all dependencies, ESLint (strict + a11y + prettier), Prettier, EditorConfig, `.gitattributes`, Husky + lint-staged, Vitest.
- ☑ `base` comes from the `BASE_PATH` env var (shell or `.env*` via `loadEnv`, documented in `.env.example`; default `/`). CI uses the repository variable `BASE_PATH` if set, otherwise `/<repo name>/` (`/maddevs-test-task/`).
- ☑ `npx msw init public` (worker 3.0.8 matches the package).
- ☑ Deleted the template files (`App.css`, `index.css`, `src/assets/*`, `public/icons.svg`); README replaced with a Russian stub; `index.html` has `lang="ru"` and the Russian title.
- ☑ `src/mocks/{handlers,browser,enableMocking}.ts`. `enableMocking()` is awaited in `main.tsx` before render (top-level await) and enabled in production too. MSW 3 renamed `onUnhandledRequest` → `onUnhandledFrame`. If the worker fails to start, the app still renders and shows the API error state.
- ☑ Temporary `GET /api/health` handler + hello-world `App` that shows «Mock API: работает» — checks the deploy end to end. Replaced in Phase 4.
- ☑ `.github/workflows/deploy.yml`: on push to `main` (and on PRs without deploying), Node 22, `npm ci` → `lint` → `typecheck` → `format:check` → `test` → `build` → `upload-pages-artifact` → `deploy-pages`.
- ☑ Leftovers: `coverage` in `.gitignore`, `engines.node >= 22`, `@types/node@^22`.
- ☐ **Manual:** in the GitHub repo settings, set Pages → Source = GitHub Actions; push `main`; open `https://elmurat-karabekov.github.io/maddevs-test-task/` and check that it says «Mock API: работает».
- ☐ **Manual:** send the questions from section 2 to the reviewer.

### Phase 1. Domain + unit tests (≈1 h) — ☑ done

- ☑ `time.ts`: `WORKDAY_START = 540`, `WORKDAY_END = 1080`, `SLOT_STEP = 30`, `MIN = 30`, `MAX = 120`. Starts are 09:00–17:30, ends 09:30–18:00. Also `toMinutes`, `toTime`, `roundUpToSlot`, `isValidTimeString`.
- ☑ `rules.ts`, one function per rule:
  - Rule 1, within the workday: `start ≥ 09:00 && end ≤ 18:00`
  - Rule 2: `start < end`
  - Rules 3–4: `30 ≤ end − start ≤ 120`
  - Rule 5, overlap: `aStart < bEnd && bStart < aEnd`, so bookings that only touch are allowed
  - Rule 6, not in the past: a past date is fully blocked; for today, `start ≥ now` (on the 30-min grid this equals `start ≥ roundUpToSlot(now)`)
  - Rule 7: `findConflict(bookings, input, excludeId)` skips the booking being edited
  - plus `isOnGrid` (A1) and `isReadOnly(booking, now)` (A3)
  - `validateBooking(input, { bookings, now, excludeId })` returns a list of typed errors `{ code, message }` (Russian messages). The server uses it as is.
- ☑ `options.ts`:
  - `getStartOptions`: each start option is disabled when it is in the past or inside a booking.
  - `getEndOptions(start)`: end options run from `start+30` to `min(start+120, 18:00, next booking start)`.
  - Each option carries a `reason` that is used as a tooltip and an `aria` description.
- ☑ `schema.ts`:
  - `bookingInputSchema` checks shape and format (`YYYY-MM-DD`, `HH:mm`, title ≤ 100 characters). It is shared by the form and the handlers' body parsing.
  - `createBookingFormSchema(ctx)` adds `superRefine` → `validateBooking`, mapping each error to the right field (`start` / `end` / `root`).
- ☑ Tests (`it.each` tables, `vi.setSystemTime` for "now"):
  - touching bookings 10–11 and 11–12 are OK, and 10:30–11:30 conflicts
  - durations of exactly 30 and 120 minutes are OK, and 150 is rejected
  - 17:30–18:00 is OK, 08:30 and 18:30 are rejected
  - `start == end` and `start > end` are rejected
  - off-grid 10:15 is rejected
  - with now = 10:10 today, 10:00 is rejected and 10:30 is OK; yesterday is rejected
  - editing a booking without changing it raises no conflict (rule 7), and editing it into a neighbour does conflict
  - end options stop at the next booking
- ☑ Also added: `index.ts` (barrel), `testUtils.ts` (fixtures), `time.test.ts`, `schema.test.ts`, `pickEnd()` (re-clamps the end when the start changes), `toNow(date)` (the only place a `Date` enters the domain). 108 tests.

### Phase 2. Mock API (≈0.75 h) — ☑ done

- ☑ `api/contract.ts`: the wire contract shared by client and mock: paths, `ApiErrorBody { code: 'VALIDATION'|'READ_ONLY'|'CONFLICT'|'NOT_FOUND'|'INTERNAL', message, details?, conflictingBooking? }`.
- ☑ `mocks/storage.ts`: `localStorage` with an in-memory fallback (Node tests, private mode); JSON read with validation.
- ☑ `mocks/store.ts`: a `Map` persisted under `mrb:bookings:v1`, validated on load (corrupted data → re-seed); `list` (sorted by start), `get`, `insert`, `replace`, `remove`, `reset`. `mocks/seed.ts`: demo data for today and tomorrow.
- ☑ `mocks/handlers.ts`: `createHandlers({ store, settings, now, random, bookingsUrl })`, all dependencies injected.
  - `GET ?date=`: `400` if missing/invalid, else `200` sorted.
  - `POST`: body via `bookingInputSchema`, rules via `validateBooking` → `201` / `400 { details }` / `409 { conflictingBooking }`. A conflict mixed with another violation is `400 VALIDATION` without `conflictingBooking` (tested for off-grid, too long and outside the workday, on POST and PATCH).
  - `PATCH /:id`: `404`; `400 READ_ONLY` if the booking already started (A3); partial merge (an explicit empty `title` clears it); validation with `excludeId` (rule 7) → `200` / `400` / `409`.
  - `DELETE /:id`: `404` / `400 READ_ONLY` / `204`.
- ☑ `mocks/devSettings.ts` (`mrb:dev-settings:v1`, field-by-field fallback to defaults, `subscribe()` for `useSyncExternalStore`):
  - `latency`: `none` | `realistic` (400–800 ms, default) | `slow` (2–3 s).
  - `forceConflict`: one-shot. `conflictRate`: 0…1, default 0.
  - Simulated race: "another user" really inserts a 30-minute booking in the first free slot of the requested range, then the server answers `409`. For PATCH the slot is taken outside the edited booking, so stored data never overlaps; if there is nothing to take, no conflict is simulated.
  - `serverError`: every endpoint returns `500 INTERNAL`.
- ☑ `mocks/browser.ts` builds the default instances (`bookingStore`, `devSettings` exported for the DevPanel). The placeholder `App` now lists today's bookings from `GET /api/bookings` (the `/api/health` stub is gone).
- ☑ Tests: `handlers.test.ts` (`msw/node`, every status code and every dev setting), `store.test.ts` (persistence, corrupted data, seed across a month boundary, settings). 152 tests in total.
- Note: MSW in Node can't resolve relative handler paths, so `bookingsUrl` is injectable; the browser uses `/api/bookings`.

### Phase 3. API layer + queries (≈0.5 h) — ☑ done

- ☑ `api/types.ts`: `ApiError` (`status`, `code: ApiErrorCode | 'NETWORK' | 'UNKNOWN'`, user-facing Russian `message`, `details`, `conflictingBooking`) plus `isApiError`, `isApiErrorCode`, `isClientError`.
- ☑ `api/http.ts`: `createHttpClient({ baseUrl, fetch })`.
  - JSON in and out; `204` → `undefined`; 2xx bodies are validated with a Zod schema (mismatch → `UNKNOWN`).
  - Non-2xx → `ApiError` from the body, parsed leniently (unknown codes and malformed fields are dropped); without a usable body, the code and message fall back by status.
  - A thrown `fetch` → `NETWORK`; `AbortError` is rethrown as is, so TanStack can cancel.
- ☑ `api/bookingsApi.ts`: `interface BookingsApi { list, create, update, remove }`, `createHttpBookingsApi()`, and the app instance. `VITE_API_BASE_URL` (typed in `src/env.d.ts`, documented in `.env.example`) points to a real backend; when it is set, `main.tsx` does not start MSW.
- ☑ `api/queries.ts`:
  - `BookingsApiContext` (defaults to the HTTP instance) lets tests or another backend swap the implementation. Components only use the hooks `useBookings`, `useCreateBooking`, `useUpdateBooking`, `useDeleteBooking`.
  - Options are plain factories (`bookingsQueryOptions`, `bookingMutations.*`), so the cache policy is tested without React.
  - `bookingKeys.byDate(date)` = `['bookings', date]`.
  - **Success:** the cached day is updated at once (`api/bookingsCache.ts`, sorted), then refetched in the background.
  - **Stale-data error** (`CONFLICT`, `NOT_FOUND`, `READ_ONLY`): the refetch is awaited in `onError`, so the UI gets the error and the fresh list together (rule 8).
  - **Other errors:** the cache is kept.
  - Changed from the original plan: invalidation is not in `onSettled`.
- ☑ `app/queryClient.ts`: queries retry once except on 4xx; mutations never retry; `staleTime` 30 s; refetch on window focus.
- ☑ `domain/booking/schema.ts`: `bookingSchema` (with `id`), shared by response validation and the mock store.
- ☑ Tests: `http.test.ts` (requests, responses, every error path); `bookingsApi.test.ts` (contract: the real client against the real mock handlers); `queries.test.ts` (cache policy with `MutationObserver` + a stateful fake API, `isStaleDataError`, cache helpers, retry policy). 198 tests in total.
- Note: `invalidateQueries` refetches only _active_ queries. The visible day always has an observer, so it refetches; other days are just marked stale.

### Phase 4. UI (≈1.75 h)

- ☐ **Page / date:** `useSelectedDate` reads and writes `?date=YYYY-MM-DD` (`replaceState`; an invalid value falls back to today). The DatePicker uses the `ru` locale.
  - A past date shows the timeline read-only, with an info Alert «Прошедшая дата — только просмотр».
- ☐ **Timeline (`DayTimeline`):**
  - Hour axis from 09 to 18; booking blocks positioned by minutes.
  - Free 30-minute slots are `<button>`s that pre-fill the create form with `start = slot`, `end = slot + 30`.
  - Past and read-only items are greyed out and not interactive.
  - Clicking a booking block that isn't read-only opens edit mode.
  - Each block has an `aria-label`, e.g. «Бронь 10:00–11:00, Планёрка».
  - The conflicting booking from a 409 is highlighted for a few seconds.
- ☐ **Form (`BookingForm`):**
  - RHF with `zodResolver(createBookingFormSchema(ctx))`; `ctx` is rebuilt when the bookings change.
  - Start/end are `Select`s fed by `options.ts`, with disabled options. Changing the start re-clamps the end.
  - Optional title.
  - Create mode: a «Забронировать» button.
  - Edit mode: «Сохранить», «Отмена», «Удалить» (opens `DeleteDialog`).
  - Submit: the button is disabled with a spinner, and the fields are disabled too.
- ☐ **409 flow (rule 8):** keep the form values (reset only on success).
  - Show `<Alert role="alert">` «Это время только что заняли. Список обновлён — выберите другое время.»
  - The list refetches through invalidation, and the new booking becomes visible and highlighted.
  - The options recompute, so the user can fix the times without retyping.
- ☐ **404 flow** (the booking was deleted elsewhere): an Alert, a refetch, and the form goes back to create mode.
  - A DELETE that returns 404 counts as "already deleted": show an info snackbar.
- ☐ **States:** loading → timeline skeleton; empty → EmptyState with the CTA «Создать бронь» (hidden on past dates); error → ErrorState with «Повторить» (`refetch`); a refetch keeps the old data plus a thin progress bar.
  - A Snackbar confirms create, update and delete.
- ☐ **Responsive:** `md+` puts the timeline and form side by side in a `Grid`; on `xs` they stack and the form comes first after a slot is selected.
  - Check at 360 px.
- ☐ **Accessibility:**
  - Labelled controls; `aria-describedby` for errors.
  - Full keyboard support: the timeline is made of buttons, and the focus outline is visible.
  - Focus returns to the trigger after the dialog closes; after a successful submit it goes to the new booking.
  - Alerts use `role="alert"`; `lang="ru"` in `index.html`; the title is «Бронирование переговорной».
- ☐ **DevPanel** (collapsible, also on the deployed demo, marked «Только для демо»): the toggles from Phase 2 plus «Сбросить данные».

### Phase 5. README + delivery (≈0.5 h)

- ☐ README (in Russian):
  - Links: demo and repository.
  - How to run: `npm i`, `npm run dev`, `test`, `build`.
  - Architecture diagram (UI → hooks → BookingsApi → fetch → MSW → domain rules) and why the rules are shared.
  - How to reproduce the 409 (DevPanel, or two tabs).
  - Assumptions (section 2).
  - Done / not done / what would be next.
  - Time spent per phase.
- ☐ Final check: `npm run lint && npm run typecheck && npm test && npm run build`, then click through the deployed demo (create, edit, delete, 409, error, empty, mobile).
- ☐ Export the AI chat history to `.md` (required deliverable) and include it in the repo, e.g. `docs/ai-chat.md`.
- ☐ Send the repo link, the demo link and the chat `.md`.

## 5. Priorities if time runs out

1. **Must:** domain + tests, mock API with 409, the full CRUD UI, the 409 flow, loading/empty/error/submitting states, the deploy, the README.
2. **Should:** DevPanel, highlighting the conflicting booking, 404 flow, `handlers.test.ts`, `http.test.ts`, the a11y polish.
3. **Could:** an RTL integration test for the 409 flow (it needs `jsdom` + `@testing-library/react` and `*.test.tsx` in the Vitest `include`), changing the date in edit mode, a "now" line on the timeline, a dark theme.

Anything not finished from (2) and (3) goes into the README section "Что бы доделал".

## 6. Changes compared with the initial plan

- Added: a **questions/assumptions table** (the task asks for questions); the **AI chat `.md`** deliverable; a **read-only rule for bookings that already started** (A3), which the initial plan left undefined.
- The Zod schema became a **factory with context** (`bookings`, `now`, `excludeId`). A static schema can't express the "past" and "conflict" rules. Plus `validateBooking()` as the single entry point the server uses.
- `options.ts` holds the disabled-option logic; the end options are clamped by the next booking.
- Mock: the random-conflict rate is **0 by default**; added `forceServerError` (to show the error state), «Сбросить данные», seed relative to today, and `400` for off-grid times.
- Handling of **404 and network errors** in the UI and `ApiError`; mutations invalidate in `onSettled`.
- `enableMocking` is awaited before render; API paths stay absolute under the Pages base path.
- CI runs lint, typecheck and tests before deploying.
- Handler and HTTP tests; an explicit must/should/could list for the timebox.
- Phase 0 is shorter because most of the setup is done; the UI phase gets +15 min.
