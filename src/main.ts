import './style.css';
import { Vector3 } from 'three';
import { Editor } from './building/editor';
import { BUILD, PHYSICS, PLATFORM, PLAYER } from './core/config';
import { startLoop } from './core/loop';
import { loadSettings, saveSettings } from './core/settings';
import { createBody, stepBody } from './physics/body';
import { raycast, type Hit } from './physics/raycast';
import { Input } from './player/input';
import { createEffects } from './render/effects';
import { createGhost } from './render/ghost';
import { drawArt } from './render/art';
import { createLamps } from './render/lamps';
import { createMuralView } from './render/muralView';
import { readImage } from './ui/readImage';
import { createGamepad } from './player/gamepad';
import { createPadFocus } from './ui/padFocus';
import { createView } from './render/scene';
import { renderThumbnails } from './render/thumbnails';
import { createWorldView } from './render/worldView';
import { createHotbar } from './ui/hotbar';
import { t } from './ui/i18n';
import { createLibrary } from './ui/library';
import { createMenu, type MenuAction } from './ui/menu';
import { createWelcome } from './ui/welcome';
import { createSettingsPanel } from './ui/settingsPanel';
import { createTouchControls, type Action } from './ui/touchControls';
import { createWorldsPanel } from './ui/worldsPanel';
import { preventZoom } from './ui/noZoom';
import { setupPwa } from './pwa/pwa';
import { WorldRepository } from './storage/repository';
import { WorldSession } from './storage/session';
import { imageId } from './storage/format';
import { World } from './world/world';

type Screen = 'welcome' | 'menu' | 'playing' | 'library' | 'settings' | 'worlds';

const KEY_ACTIONS: Record<string, Action> = {
  KeyE: 'library', KeyR: 'rotate', KeyV: 'select', KeyC: 'copy', KeyM: 'move',
  KeyF: 'interact', KeyP: 'paint', KeyX: 'delete', Delete: 'delete', KeyZ: 'undo', KeyY: 'redo', Escape: 'menu',
  BracketRight: 'wider', BracketLeft: 'narrower', Equal: 'higher', Minus: 'lower', Digit0: 'oneBlock',
};

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const canvas = element('#game') as HTMLCanvasElement;
const hud = element('#hud');
const stats = element('#stats');
const settings = loadSettings();
const coarse = window.matchMedia('(pointer: coarse)');
/** Phones and tablets play in landscape only; matches the overlay in style.css. */
const portrait = window.matchMedia('(pointer: coarse) and (orientation: portrait)');
let screen: Screen = 'welcome';
/** Closing the settings returns to wherever they were opened from. */
let settingsFrom: Screen = 'menu';

/** A mouse locks the pointer; touch screens and forced buttons use dragging. */
const usesPointerLock = () => !padActive && !coarse.matches && settings.touch !== 'on';
const showsButtons = () => settings.touch === 'on'
  || (settings.touch === 'auto' && coarse.matches && !padActive);
/** True while a gamepad is the last thing used; it cannot lock the pointer. */
let padActive = false;

const input = new Input(() => isPlaying());
let onPlay = () => {};
let onMenuAction = (_action: MenuAction) => {};
preventZoom();
const menu = createMenu(element('#menu'), () => onPlay(), () => show('settings'), (a) => onMenuAction(a));
menu.setLang(settings.lang);
const welcome = createWelcome(element('#welcome'), () => {
  screen = 'menu';
  welcome.hide();
});
welcome.setLang(settings.lang);
// Before anything was played there is nothing unsaved, so a new version can load by itself.
let hasPlayed = false;
const pwa = setupPwa(() => menu.setPwa(pwa?.canInstall() ?? false, pwa?.canUpdate() ?? false),
  () => !hasPlayed && (screen === 'welcome' || screen === 'menu'));

const isPlaying = () => screen === 'playing' && !portrait.matches;
portrait.addEventListener('change', () => input.reset());

let onScreen = (_next: Screen) => {};

function show(next: Screen): void {
  if (next === 'settings') settingsFrom = screen;
  screen = next;
  hasPlayed ||= next === 'playing';
  input.reset();
  menu.setVisible(next === 'menu');
  hud.hidden = next !== 'playing';
  onScreen(next);
  if (next !== 'playing' && document.pointerLockElement) document.exitPointerLock();
}

function play(): void {
  if (!usesPointerLock()) return show('playing');
  lockPointer();
}

/** Some browsers return a promise, others report failure only through an event. */
function lockPointer(): void {
  if (!canvas.requestPointerLock) return playUnlocked();
  Promise.resolve(canvas.requestPointerLock()).catch(playUnlocked);
}

/** TV browsers and gamepad cursors cannot lock the pointer: play anyway, dragging to look. */
function playUnlocked(): void {
  if (screen !== 'playing') show('playing');
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) show('playing');
  // Esc releases the lock; panels that release it on purpose set the screen first.
  else if (screen === 'playing') show('menu');
});
document.addEventListener('pointerlockerror', playUnlocked);

async function boot(): Promise<void> {
  const view = createView(canvas, PLATFORM.size);
  const world = new World(PLATFORM.size, PLATFORM.height);
  const worldView = createWorldView(view.scene, world);
  const ghost = createGhost(view.scene);
  const effects = createEffects(view.scene);
  const images = renderThumbnails();
  welcome.setBlocks(['cube_brick', 'cube_wood', 'cube_glass', 'stair_stone', 'cube_stone'].map((id) => images.get(id)!));
  const body = createBody(0, 0, 0);

  const bar = createHotbar(element('#hotbar'), images, () => show('library'));
  const editor = new Editor(world, bar.selected, () => body, () => input.yaw);
  const art = new Map<string, string>();
  const ownImages = () => session?.images ?? localImages;
  const localImages: Record<string, string> = {};
  const imageSource = (id: string) => {
    if (!id.startsWith('art:')) return ownImages()[id] ?? '';
    let data = art.get(id);
    if (!data) art.set(id, (data = drawArt(id)));
    return data;
  };
  const murals = createMuralView(view.scene, world, imageSource);
  const lamps = createLamps(view.scene, world);
  const library = createLibrary(element('#library'), images, bar.selected, (id) => {
    bar.assign(id);
    play();
  }, () => play(), {
    brush: editor.brush,
    ids: () => Object.keys(ownImages()),
    source: imageSource,
    upload: async (file) => {
      const data = await readImage(file);
      if (session) return session.addImage(data);
      const id = imageId(data);
      localImages[id] = data;
      return id;
    },
  });

  editor.onEdit = (changes) => effects.add(changes);

  const direction = new Vector3();
  let target: Hit | null = null;
  const aim = () => {
    view.camera.getWorldDirection(direction);
    target = raycast(world, view.camera.position, direction, BUILD.reach);
  };

  const act = (action: Action) => {
    aim();
    switch (action) {
      case 'primary': return editor.primary(target);
      case 'secondary': return editor.secondary(target);
      case 'pick': {
        const at = target?.block;
        if (!at) return;
        const block = world.get(at.x, at.y, at.z)!;
        bar.assign(block.id);
        if (block.color !== undefined) editor.brush.color = block.color;
        if (block.image) editor.brush.image = block.image;
        return;
      }
      case 'rotate': return editor.rotate();
      case 'interact': return editor.interact(target);
      case 'paint': return editor.paint(target);
      case 'select': return editor.toggleSelect();
      case 'copy': return editor.copy();
      case 'move': return editor.move();
      case 'delete': return editor.deleteSelection();
      case 'undo': return editor.undo();
      case 'redo': return editor.redo();
      case 'cancel': return editor.cancel();
      case 'wider': return editor.resize(1, 0);
      case 'narrower': return editor.resize(-1, 0);
      case 'higher': return editor.resize(0, 1);
      case 'lower': return editor.resize(0, -1);
      case 'oneBlock': return editor.resetSize();
      case 'nextSize': return editor.nextSize();
      default: return show(action);
    }
  };

  let session: WorldSession | undefined;
  const saveLine = element('#save');
  const showSaveState = () => {
    const { lang } = settings;
    let text = t(lang, 'noStorage');
    if (session) {
      const { state, savedAt } = session.autosave;
      const time = savedAt ? ` ${new Date(savedAt).toLocaleTimeString(lang, { timeStyle: 'short' })}` : '';
      text = session.current ? `${t(lang, state)}${state === 'saved' ? time : ''}` : '';
    }
    saveLine.textContent = text;
    menu.setStatus(text);
  };
  const refreshWorld = () => {
    menu.setWorld(session?.current?.name ?? null);
    showSaveState();
  };

  const worlds = createWorldsPanel(element('#worlds'), () => session, () => settings.lang,
    () => play(), () => show('menu'), refreshWorld);

  const newName = async () => `${t(settings.lang, 'worldName')} ${(await session!.list()).length + 1}`;
  let busy = false;
  /** Creates the first world on demand, then starts playing. */
  onPlay = () => {
    if (!session || session.current) return play();
    if (busy) return;
    busy = true;
    // Pointer lock needs the click itself, so it is requested before any waiting.
    play();
    void worlds.run(async () => session!.create(await newName())).finally(() => (busy = false));
  };
  onMenuAction = (action) => {
    if (action === 'install') return void pwa.install();
    if (action === 'update') {
      // Store everything before the page reloads into the new version.
      session?.savePlayer();
      return void (session?.autosave.flush() ?? Promise.resolve(true)).then(async (ok) => {
        if (ok) await pwa.update();
      });
    }
    if (action === 'new' && session) {
      play();
      void worlds.run(async () => session!.create(await newName()));
    } else {
      show('worlds');
      if (action === 'import' && session) worlds.chooseFile();
    }
  };

  const touch = createTouchControls(element('#controls'), canvas, input, act, isPlaying);

  const updateInputMode = () => document.body.classList.toggle('touch', showsButtons());
  const setPadActive = (active: boolean) => {
    if (padActive === active) return;
    padActive = active;
    document.body.classList.toggle('pad', active);
    updateInputMode();
  };

  const applySettings = () => {
    menu.setLang(settings.lang);
    welcome.setLang(settings.lang);
    element('#rotate p').textContent = t(settings.lang, 'rotateDevice');
    bar.setLang(settings.lang);
    library.setLang(settings.lang);
    touch.setLookSpeed(settings.touchSpeed);
    input.sensitivity = 0.0022 * settings.lookSpeed;
    updateInputMode();
    view.setLowQuality(settings.quality === 'low' || (settings.quality === 'auto' && coarse.matches));
    stats.hidden = !settings.showStats;
    view.setNight(settings.night);
    saveSettings(settings);
    showSaveState();
  };
  const panel = createSettingsPanel(element('#settings'), settings, applySettings,
    () => (settingsFrom === 'playing' ? play() : show('menu')));
  applySettings();
  coarse.addEventListener('change', applySettings);

  const focus = createPadFocus(() => element(`#${screen}`));
  const gamepad = createGamepad({
    isPlaying,
    hasSelection: () => editor.hasSelection(),
    move: (x, y) => (input.pad = { x, y }),
    look: (x, y, dt) => {
      // About 160 degrees per second at full tilt, scaled by the look speed.
      const pixels = (2.8 * dt * settings.padSpeed) / input.sensitivity;
      input.look(x * pixels, y * pixels * 0.75);
    },
    jump: () => input.jump(),
    toggleRun: () => (input.padRun = !input.padRun),
    slot: (step) => bar.scroll(step),
    act,
    focus: (direction) => focus.move(direction),
    confirm: () => focus.confirm(),
    back: () => {
      if (portrait.matches || screen === 'welcome') return;
      if (screen === 'menu' || screen === 'library') onPlay();
      else if (screen === 'settings' && settingsFrom === 'playing') play();
      else show('menu');
    },
    used: () => setPadActive(true),
  });
  // Real mouse or touch input hands control back.
  for (const type of ['mousemove', 'pointerdown']) {
    window.addEventListener(type, (e) => {
      if (!e.isTrusted) return;
      focus.clear();
      setPadActive(false);
    });
  }

  onScreen = (next) => {
    focus.clear();
    library.setOpen(next === 'library');
    panel.setOpen(next === 'settings');
    worlds.setOpen(next === 'worlds');
    if (next !== 'playing') session?.savePlayer();
  };

  window.addEventListener('mousedown', (e) => {
    if (screen !== 'playing') return;
    if (!document.pointerLockElement) {
      // A desktop browser may refuse just after Esc; the next click on the scene retries.
      if (e.target === canvas && usesPointerLock()) lockPointer();
      return;
    }
    e.preventDefault();
    const action = (['primary', 'pick', 'secondary'] as const)[e.button];
    if (action) act(action);
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => {
    if (screen === 'playing' && e.deltaY !== 0 && !e.ctrlKey) bar.scroll(Math.sign(e.deltaY));
  }, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey && /^(Equal|Minus|Digit0)$/.test(e.code)) return;
    if (screen !== 'playing') {
      const typing = e.target instanceof HTMLInputElement;
      if (screen === 'library' && !typing && e.code === 'KeyE') play();
      else if (e.code === 'Escape' && screen !== 'menu' && screen !== 'welcome') show('menu');
      return;
    }
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) return bar.select(Number(digit[1]) - 1);
    const action = KEY_ACTIONS[e.code];
    if (action) act(action);
  });

  const previous = { x: body.x, y: body.y, z: body.z };
  const player = {
    get: () => ({ x: body.x, y: body.y, z: body.z, yaw: input.yaw, pitch: input.pitch }),
    set(state = { x: 0, y: 0, z: 0, yaw: 0, pitch: -0.1 }) {
      Object.assign(body, createBody(state.x, state.y, state.z), { onGround: state.y === 0 });
      Object.assign(previous, { x: state.x, y: state.y, z: state.z });
      input.yaw = state.yaw;
      input.pitch = state.pitch;
    },
  };
  try {
    const repo = await WorldRepository.open();
    session = new WorldSession(repo, world, player, () => {
      editor.reset();
      refreshWorld();
    }, showSaveState);
    await session.loadImages();
    await session.openLast();
    void navigator.storage?.persist?.();
  } catch (error) {
    console.error('Storage unavailable', error);
    session = undefined;
  }
  refreshWorld();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) session?.savePlayer();
  });
  window.addEventListener('pagehide', () => session?.savePlayer());
  // Warn only while something is still waiting to be written.
  window.addEventListener('beforeunload', (e) => {
    if (session && session.autosave.state !== 'saved') e.preventDefault();
  });
  let frames = 0;
  let elapsed = 0;
  let eye = 0;
  startLoop(
    PHYSICS.step,
    () => {
      Object.assign(previous, { x: body.x, y: body.y, z: body.z });
      if (isPlaying()) stepBody(body, input.intent(), PHYSICS.step, world.bounds, world.solidsIn);
    },
    (alpha, frame) => {
      gamepad.update(frame);
      const playing = isPlaying();
      const lerp = (a: number, b: number) => (playing ? a + (b - a) * alpha : b);
      const feet = lerp(previous.y, body.y);
      // Ease the eye over steps so stairs and ramps do not jolt the view.
      eye = body.onGround && Math.abs(feet - eye) < 0.7 ? eye + (feet - eye) * (1 - Math.exp(-18 * frame)) : feet;
      view.camera.position.set(lerp(previous.x, body.x), eye + PLAYER.eyeHeight, lerp(previous.z, body.z));
      view.camera.rotation.set(input.pitch, input.yaw, 0);
      const changed = worldView.sync();
      if (changed) murals.sync();

      ghost.hide();
      if (playing) aim();
      if (playing && target && editor.mode === 'build') {
        const blocks = editor.preview(target);
        ghost.show(blocks, editor.canBuild(blocks));
      } else if (playing && target && editor.mode === 'paste') {
        const blocks = editor.pasted(target);
        ghost.show(blocks, editor.canPaste(blocks));
      }
      ghost.frame(editor.region(target));
      touch.update({
        lang: settings.lang, mode: editor.mode, selection: editor.hasSelection(),
        visible: showsButtons(), buttons: { ...settings.buttons }, size: editor.size,
      });
      lamps.update(frame, view.camera.position, changed);
      effects.update(frame);
      view.render();

      frames++;
      elapsed += frame;
      if (elapsed >= 0.5) {
        stats.textContent = `${Math.round(frames / elapsed)} fps · ${view.renderer.info.render.calls} draws · ${Math.round(view.renderer.info.render.triangles / 1000)}k tris`;
        frames = elapsed = 0;
      }
    },
  );
}

boot().catch((error) => {
  console.error(error);
  welcome.hide();
  screen = 'menu';
  menu.showError('noWebgl');
});
