import type { CarStyle } from '../vehicle/options';

export const BUTTON_GROUPS = ['joystick', 'jump', 'run', 'build', 'rotate', 'interact', 'edit', 'history'] as const;
export type ButtonGroup = (typeof BUTTON_GROUPS)[number];

export interface Settings {
  lang: 'ar' | 'en';
  /** On-screen buttons: follow the device, or force them. */
  touch: 'auto' | 'on' | 'off';
  buttons: Record<ButtonGroup, boolean>;
  /** Look sensitivity, one per device: mouse, touch drag and gamepad stick. */
  lookSpeed: number;
  touchSpeed: number;
  padSpeed: number;
  /** 'auto' lowers quality on touch devices. */
  quality: 'auto' | 'high' | 'low';
  showStats: boolean;
  night: boolean;
  /** Sound volume 0..1; 0 is silent. */
  volume: number;
  ambient: boolean;
  carStyle: CarStyle;
  carColor: number;
}

const STORE = 'joudcraft.settings';

const defaults = (): Settings => ({
  lang: 'ar',
  touch: 'auto',
  buttons: Object.fromEntries(BUTTON_GROUPS.map((g) => [g, true])) as Record<ButtonGroup, boolean>,
  lookSpeed: 1,
  touchSpeed: 1,
  padSpeed: 1,
  quality: 'auto',
  showStats: false,
  night: false,
  volume: 0.7,
  ambient: true,
  carStyle: 'sport',
  carColor: 0,
});

export function loadSettings(): Settings {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Settings>;
    // Older settings had a single speed; keep the player's choice for every device.
    const old = saved.lookSpeed ?? base.lookSpeed;
    return { ...base, touchSpeed: old, padSpeed: old, ...saved, buttons: { ...base.buttons, ...saved.buttons } };
  } catch {
    return base; // Storage may be unavailable or corrupted; defaults still work.
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch (error) {
    console.warn('Settings were not saved', error);
  }
}
