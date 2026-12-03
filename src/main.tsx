import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { enableMocking } from './mocks/enableMocking';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found');

// The mock API answers only when no real backend is configured.
if (!import.meta.env.VITE_API_BASE_URL) {
  try {
    await enableMocking();
  } catch (error) {
    // Render anyway: API calls will fail and the UI shows its error state.
    console.error('Failed to start the mock API (MSW):', error);
  }
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
