/**
 * Starts the MSW service worker. The demo has no real backend, so mocking is
 * enabled in production builds too. Must be awaited before the first render,
 * otherwise the first requests would reach the network.
 */
export async function enableMocking(): Promise<void> {
  const { worker } = await import('./browser');
  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: 'bypass',
    quiet: import.meta.env.PROD,
  });
}
