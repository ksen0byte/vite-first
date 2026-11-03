import {setupActivationScreen} from '../screens/activation-screen.ts';
import {detectPlatform, resolveStartup} from './tauri-licensing.ts';
import type {Grant} from './domain.ts';

/** Mount the application only after web access or desktop activation is granted. */
export async function startLicensedApp(
  appContainer: HTMLElement,
  mount: (grant: Grant) => void,
): Promise<void> {
  const startup = await resolveStartup(detectPlatform());
  if (startup._tag === 'Run') {
    mount(startup.grant);
    return;
  }
  const cleanup = setupActivationScreen(appContainer, startup.lock, startup.licensing, (grant) => {
    cleanup();
    mount(grant);
  });
}
