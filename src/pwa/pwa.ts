import { registerSW } from 'virtual:pwa-register';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

/** Reports when installing or updating is possible; the menu shows the buttons. */
export function setupPwa(onChange: () => void, canAutoUpdate: () => boolean = () => false) {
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
      // Apply at once on the title screen or menu; never in the middle of building.
      if (canAutoUpdate()) void update(true);
      else onChange();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Browsers look for a new version only on navigation; installed apps stay open for days.
      const check = () => {
        if (!document.hidden && navigator.onLine) registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      window.setInterval(check, 15 * 60 * 1000);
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
