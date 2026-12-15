import type {FullConfig} from '@playwright/test';
import {createServer} from 'vite';

// Own Vite directly so teardown doesn't depend on killing an npm process tree on Windows.
export default async function setup(config: FullConfig) {
  const url = new URL(config.projects[0].use.baseURL!);
  if (!process.env.CI) {
    const response = await fetch(url, {signal: AbortSignal.timeout(2000)}).catch(() => undefined);
    await response?.body?.cancel();
    if (response?.ok) return;
  }

  const server = await createServer({
    mode: config.metadata.viteMode ?? 'development',
    server: {host: url.hostname, port: Number(url.port), strictPort: true},
  });
  try {
    await server.listen();
  } catch (error) {
    await server.close();
    throw error;
  }
  return async () => { await server.close(); };
}
