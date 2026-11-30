import { describe, expect, it } from 'vitest';
import { createGamepad, stick, type PadHandlers } from '../src/player/gamepad';
import { fitPicture } from '../src/ui/readImage';

function setup(playing = true, selection = false) {
  const log: string[] = [];
  const pad = {
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
  };
  const state = { playing, move: [0, 0] };
  const handlers: PadHandlers = {
    isPlaying: () => state.playing,
    hasSelection: () => selection,
    move: (x, y) => (state.move = [x, y]),
    look: () => {},
    jump: () => log.push('jump'),
    toggleRun: () => log.push('run'),
    slot: (s) => log.push(`slot ${s}`),
    act: (a) => {
      log.push(a);
      if (a === 'library') state.playing = false;
    },
    focus: (d) => log.push(`focus ${d}`),
    confirm: () => log.push('confirm'),
    back: () => log.push('back'),
    used: () => {},
  };
  const gamepad = createGamepad(handlers, () => [pad]);
  const press = (...ids: number[]) => pad.buttons.forEach((b, i) => (b.pressed = ids.includes(i)));
  return { log, pad, state, press, tick: (dt = 0.016) => gamepad.update(dt) };
}

describe('gamepad', () => {
  it('ignores drift and reaches full speed', () => {
    expect(stick(0.1, -0.1)).toEqual({ x: 0, y: 0 });
    expect(stick(1, 0).x).toBeCloseTo(1);
  });

  it('acts once per press and maps the stick forward', () => {
    const g = setup();
    g.pad.axes[1] = -1;
    g.press(0, 7);
    g.tick();
    g.tick();
    expect(g.log).toEqual(['jump', 'primary']);
    expect(g.state.move[1]).toBeCloseTo(1);
  });

  it('edits the selection with the face buttons', () => {
    const g = setup(true, true);
    g.press(2);
    g.tick();
    expect(g.log).toEqual(['copy']);
  });

  it('does not leak a press into the panel it opened', () => {
    const g = setup();
    g.press(3);
    g.tick();
    g.tick();
    expect(g.log).toEqual(['library']);
  });

  it('navigates menus with a repeat delay', () => {
    const g = setup(false);
    g.press(13);
    g.tick();
    g.tick(0.1);
    g.tick(0.4);
    expect(g.log).toEqual(['focus down', 'focus down']);
  });
});

describe('picture fitting', () => {
  it('keeps normal pictures whole and crops the middle of long ones', () => {
    expect(fitPicture(1600, 900)).toMatchObject({ sx: 0, sy: 0, width: 1024, height: 576 });
    expect(fitPicture(4000, 500)).toMatchObject({ sx: 1500, sw: 1000, sh: 500, width: 1000, height: 500 });
    expect(fitPicture(300, 3000)).toMatchObject({ sy: 1200, sw: 300, sh: 600 });
  });
});
