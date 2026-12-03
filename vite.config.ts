/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // BASE_PATH: public path the app is served from, e.g. `/maddevs-test-task/` on GitHub Pages.
  // Read from the shell or `.env*` files (shell wins). Not exposed to client code.
  const { BASE_PATH } = loadEnv(mode, process.cwd(), 'BASE_PATH');

  return {
    plugins: [react()],
    base: BASE_PATH || '/',
    test: {
      environment: 'node',
      // Node by default; component tests opt into jsdom with a `@vitest-environment jsdom` comment.
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
