import { describe, expect, it } from 'vitest';
import { Editor } from '../src/building/editor';
import { rotateGroup } from '../src/building/group';
import type { Hit } from '../src/physics/raycast';
import { World, type Vec } from '../src/world/world';

const at = (x: number, y: number, z: number): Hit => ({ block: null, place: { x, y, z } });
const on = (x: number, y: number, z: number): Hit => ({ block: { x, y, z }, place: { x, y: y + 1, z } });

function setup() {
  const world = new World(128, 64);
  const player = { x: 30, y: 0, z: 30 };
  const editor = new Editor(world, () => 'cube_wood', () => player, () => 0);
  const has = (...p: [number, number, number]) => world.get(...p) !== undefined;
  const row = () => [0, 1].forEach((x) => editor.primary(at(x, 0, 0)));
  const selectRow = (from: Vec = { x: 0, y: 0, z: 0 }) => {
    editor.toggleSelect();
    editor.primary(on(from.x, from.y, from.z));
    editor.primary(on(from.x + 1, from.y, from.z));
  };
  return { world, editor, has, row, selectRow };
}

describe('editor', () => {
  it('undoes and redoes placing and removing', () => {
    const { editor, has } = setup();
    editor.primary(at(0, 0, 0));
    editor.secondary(on(0, 0, 0));
    editor.undo();
    expect(has(0, 0, 0)).toBe(true);
    editor.undo();
    expect(has(0, 0, 0)).toBe(false);
    editor.redo();
    expect(has(0, 0, 0)).toBe(true);
  });

  it('copies a group, keeps the original and can stamp again', () => {
    const { editor, has, row, selectRow } = setup();
    row();
    selectRow();
    editor.copy();
    editor.primary(at(0, 0, 5));
    editor.primary(at(0, 0, 8));
    expect([has(0, 0, 0), has(1, 0, 5), has(1, 0, 8), editor.mode]).toEqual([true, true, true, 'paste']);
  });

  it('moves a group onto an overlapping spot in one undo step', () => {
    const { editor, has, row, selectRow } = setup();
    row();
    selectRow();
    editor.move();
    editor.primary(at(1, 0, 0));
    expect([has(0, 0, 0), has(1, 0, 0), has(2, 0, 0)]).toEqual([false, true, true]);
    editor.undo();
    expect([has(0, 0, 0), has(1, 0, 0), has(2, 0, 0)]).toEqual([true, true, false]);
  });

  it('refuses to paste over blocks or outside the platform', () => {
    const { editor, row, selectRow, world } = setup();
    row();
    selectRow();
    editor.copy();
    expect(editor.canPaste(editor.pasted(at(1, 0, 0)))).toBe(false);
    expect(editor.canPaste(editor.pasted(at(63, 0, 0)))).toBe(false);
    editor.primary(at(63, 0, 0));
    expect(world.get(63, 0, 0)).toBeUndefined();
  });

  it('deletes a selection and restores it', () => {
    const { editor, has, row, selectRow } = setup();
    row();
    selectRow();
    editor.deleteSelection();
    expect([has(0, 0, 0), has(1, 0, 0)]).toEqual([false, false]);
    editor.undo();
    expect([has(0, 0, 0), has(1, 0, 0)]).toEqual([true, true]);
  });

  it('keeps positions and directions through four turns', () => {
    const start = [
      { x: 0, y: 0, z: 0, id: 'stair_wood', rotation: 0 as const },
      { x: 2, y: 1, z: 1, id: 'cube_wood', rotation: 1 as const },
    ];
    const once = rotateGroup(start);
    expect(once[0].rotation).toBe(1);
    expect(once.map((b) => [b.x, b.y, b.z])).toEqual([[0, 0, 2], [1, 1, 0]]);
    expect(rotateGroup(rotateGroup(rotateGroup(once)))).toEqual(start);
  });
});

describe('build size', () => {
  it('builds a wall in one click and undoes it in one step', () => {
    const { world, editor } = setup();
    editor.resize(2, 1);
    editor.primary(at(0, 0, 0));
    expect(world.all()).toHaveLength(6);
    editor.undo();
    expect(world.all()).toHaveLength(0);
  });

  it('limits the size and trims what falls outside the platform', () => {
    const { world, editor } = setup();
    editor.resize(99, 99);
    expect(editor.size).toEqual({ width: 8, height: 8 });
    editor.primary(at(63, 60, 0));
    expect(world.all().length).toBeGreaterThan(0);
    expect(world.all().every((b) => world.contains(b))).toBe(true);
  });
});
