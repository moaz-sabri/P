import { registerSW } from 'virtual:pwa-register';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

/** Reports when installing or updating is possible; the menu shows the buttons. */
export function setupPwa(onChange: () => void) {
  let prompt: InstallPrompt | null = null;
  let waiting = false;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e as InstallPrompt;
    onChange();
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    onChange();
  });
  const update = registerSW({
    onNeedRefresh() {
      waiting = true;
      onChange();
    },
    onRegisterError: (error) => console.warn('Offline support unavailable', error),
  });

  return {
    canInstall: () => prompt !== null,
    canUpdate: () => waiting,
    async install(): Promise<void> {
      const event = prompt;
      prompt = null; // A prompt event can be used only once.
      onChange();
      await event?.prompt();
    },
    update: () => update(true),
  };
}
