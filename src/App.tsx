import { useEffect, useState } from 'react';

type Status = 'loading' | 'ok' | 'error';

const STATUS_TEXT: Record<Status, string> = {
  loading: 'проверка…',
  ok: 'работает',
  error: 'недоступен',
};

/** Temporary placeholder: checks that the app and the mock API work after deploy. */
function App() {
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    fetch('/api/health')
      .then((res) => setStatus(res.ok ? 'ok' : 'error'))
      .catch(() => setStatus('error'));
  }, []);

  return (
    <main>
      <h1>Бронирование переговорной</h1>
      <p>Mock API: {STATUS_TEXT[status]}</p>
    </main>
  );
}

export default App;
