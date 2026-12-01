import type { ButtonGroup, Settings } from '../core/settings';
import type { Mode } from '../building/editor';
import type { Size } from '../building/stamp';
import { dragGain, type Input } from '../player/input';
import { icon } from './icons';
import { t, type Key, type Lang } from './i18n';

export type Action = 'primary' | 'secondary' | 'pick' | 'rotate' | 'select' | 'copy' | 'move'
  | 'delete' | 'interact' | 'car' | 'paint' | 'undo' | 'redo' | 'cancel'
  | 'narrower' | 'wider' | 'lower' | 'higher' | 'oneBlock' | 'nextSize' | 'library' | 'settings' | 'menu';

const button = (action: string, icon: string, label: Key, lang: Lang, extra = '') =>
  `<button class="pad ${extra}" data-action="${action}" aria-label="${t(lang, label)}" title="${t(lang, label)}">${icon}</button>`;

/** On-screen joystick, action buttons and the context bar for the editing tools. */
export function createTouchControls(root: HTMLElement, canvas: HTMLElement, input: Input,
  act: (action: Action) => void, isPlaying: () => boolean) {
  let state: { lang: Lang; mode: Mode; selection: boolean; visible: boolean; buttons: Settings['buttons']; size: Size };
  /** How much of the HUD touch screens show: all, essentials, walking only. */
  let level = 0;
  let sizing = false;
  let signature = '';
  let stickPointer: number | null = null;
  let lookPointer: { id: number; x: number; y: number; time: number } | null = null;
  let lookScale = 1;

  const draw = () => {
    const { lang, mode, selection, visible, buttons, size } = state;
    const big = size.width > 1 || size.height > 1;
    const stepper = (label: Key, value: number, less: Action, more: Action) =>
      `<span class="stepper">${t(lang, label)}<button data-action="${less}">−</button><b>${value}</b><button data-action="${more}">+</button></span>`;
    document.body.classList.toggle('hud-mini', visible && level === 1);
    document.body.classList.toggle('hud-clean', visible && level === 2);
    const keep: ButtonGroup[][] = [[], ['joystick', 'jump', 'build'], ['joystick']];
    const on = (g: ButtonGroup) => visible && buttons[g] && (level === 0 || keep[level].includes(g));
    const editing = mode !== 'build';
    stickPointer = null;
    input.stick = { x: 0, y: 0 };
    root.innerHTML = `
      <div class="top">
        ${button('car', icon('car'), 'car', lang)}${button('menu', icon('menu'), 'pause', lang)}${button('settings', icon('settings'), 'settings', lang)}
        ${visible ? button('hud', icon('hud'), 'hudSize', lang, level ? 'lit' : '') : ''}
        ${visible && level < 2 ? button('sizing', icon('sizing'), 'buildSize', lang, sizing || big ? 'lit' : '') : ''}
        ${on('history') ? button('undo', icon('undo'), 'undo', lang) + button('redo', icon('redo'), 'redo', lang) : ''}
        ${on('edit') ? button('select', icon('select'), 'select', lang, editing ? 'lit' : '') + button('pick', icon('pick'), 'pick', lang) : ''}
      </div>
      <div class="context">
        ${!editing && sizing && visible && level < 2 ? `${stepper('width', size.width, 'narrower', 'wider')}
          ${stepper('height', size.height, 'lower', 'higher')}
          <button data-action="oneBlock">1×1</button>`
          : !editing && big ? `<span>▦ ${t(lang, 'width')} ${size.width} × ${t(lang, 'height')} ${size.height}</span>` : ''}
        ${selection ? `<button data-action="copy">${t(lang, 'copy')}</button>
          <button data-action="move">${t(lang, 'moveGroup')}</button>
          <button data-action="delete">${t(lang, 'delete')}</button>` : ''}
        ${editing ? `<span>${t(lang, mode === 'paste' ? 'hintPaste' : selection ? 'hintSelected' : 'hintSelect')}</span>
          <button data-action="cancel">${t(lang, 'cancel')}</button>` : ''}
      </div>
      ${on('joystick') ? '<div class="stick"><i></i></div>' : ''}
      <div class="actions">
        ${on('run') ? button('run', icon('run'), 'run', lang, input.touchRun ? 'lit' : '') : ''}
        ${on('interact') ? button('interact', icon('interact'), 'interact', lang) + button('paint', icon('paint'), 'paintAction', lang) : ''}
        ${on('rotate') ? button('rotate', icon('rotate'), 'rotate', lang) : ''}
        ${on('build') ? button('secondary', icon('remove'), 'removeBlock', lang) + button('primary', icon('place'), 'place', lang, 'big') : ''}
        ${on('jump') ? button('jump', icon('jump'), 'jump', lang, 'big') : ''}
      </div>`;
    if (!on('run')) input.touchRun = false;
  };

  root.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement;
    const stick = target.closest<HTMLElement>('.stick');
    const pressed = target.closest<HTMLElement>('[data-action]');
    if (!stick && !pressed) return;
    e.preventDefault(); // Keeps focus off buttons, so Space stays a jump.
    if (stick) {
      stickPointer = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      return moveStick(e, stick);
    }
    const name = pressed!.dataset.action!;
    if (name === 'hud' || name === 'sizing') {
      if (name === 'hud') level = (level + 1) % 3;
      else sizing = !sizing;
      draw();
    } else if (name === 'jump') input.jump();
    else if (name === 'run') {
      input.touchRun = !input.touchRun;
      pressed!.classList.toggle('lit', input.touchRun);
    } else act(name as Action);
  });

  function moveStick(e: PointerEvent, stick: HTMLElement): void {
    const box = stick.getBoundingClientRect();
    const radius = box.width / 2;
    let x = (e.clientX - box.left - radius) / radius;
    let y = (e.clientY - box.top - radius) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    input.stick = { x, y: -y };
    stick.querySelector('i')!.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
  }

  root.addEventListener('pointermove', (e) => {
    const stick = (e.target as HTMLElement).closest<HTMLElement>('.stick');
    if (stick && e.pointerId === stickPointer) moveStick(e, stick);
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== stickPointer) return;
    stickPointer = null;
    input.stick = { x: 0, y: 0 };
    root.querySelector<HTMLElement>('.stick i')?.style.removeProperty('transform');
  };
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);

  // Dragging the scene looks around when the pointer is not locked.
  canvas.addEventListener('pointerdown', (e) => {
    if (!isPlaying() || document.pointerLockElement || lookPointer) return;
    lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!lookPointer || e.pointerId !== lookPointer.id) return;
    const dx = e.clientX - lookPointer.x;
    const dy = e.clientY - lookPointer.y;
    // A mouse dragging (TV browsers) keeps a steady gain.
    const gain = e.pointerType === 'mouse' ? 1
      : dragGain(Math.hypot(dx, dy) / Math.max(8, e.timeStamp - lookPointer.time));
    input.look(dx * lookScale * gain, dy * lookScale * gain);
    lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
  });
  const endLook = (e: PointerEvent) => {
    if (e.pointerId === lookPointer?.id) lookPointer = null;
  };
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);

  return {
    /** Redraws only when something visible changed. */
    update(next: typeof state): void {
      const key = JSON.stringify(next);
      if (key === signature) return;
      signature = key;
      state = next;
      draw();
    },
    /** Touch drags are shorter than mouse travel, hence the base factor. */
    setLookSpeed(speed: number): void {
      lookScale = 2.2 * speed;
    },
  };
}
