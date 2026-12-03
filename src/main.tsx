import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { MOCKS_ENABLED } from './app/config';
import { enableMocking } from './mocks/enableMocking';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found');

if (MOCKS_ENABLED) {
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
