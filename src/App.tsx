import { useEffect, useState } from 'react';
import { toDateString, type Booking } from './domain/booking';

type State = { status: 'loading' } | { status: 'ok'; bookings: Booking[] } | { status: 'error' };

/** Temporary placeholder: checks that the app and the mock API work after deploy. Replaced in Phase 4. */
function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    fetch(`/api/bookings?date=${toDateString(new Date())}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setState({ status: 'ok', bookings: (await res.json()) as Booking[] });
      })
      .catch(() => setState({ status: 'error' }));
  }, []);

  return (
    <main>
      <h1>Бронирование переговорной</h1>
      {state.status === 'loading' && <p>Mock API: проверка…</p>}
      {state.status === 'error' && <p>Mock API: недоступен</p>}
      {state.status === 'ok' && (
        <>
          <p>Mock API: работает. Брони на сегодня: {state.bookings.length}</p>
          <ul>
            {state.bookings.map((b) => (
              <li key={b.id}>
                {b.start}–{b.end} {b.title}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

export default App;
