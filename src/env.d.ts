/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Base URL of a real bookings API, e.g. `https://api.example.com/api`.
   * Empty (default): requests go to `/api` and are served by the in-browser mock (MSW).
   */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
