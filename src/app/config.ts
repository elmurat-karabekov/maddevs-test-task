/** The in-browser mock API runs only when no real backend is configured. */
export const MOCKS_ENABLED = !import.meta.env.VITE_API_BASE_URL;
