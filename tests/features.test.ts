import { describe, expect, it } from 'vitest';
import { DOOR_OPEN, rotateFace, type Face } from '../src/blocks/shapes';
import { Editor } from '../src/building/editor';
import { axes, findMurals } from '../src/building/mural';
import { faceFor } from '../src/building/placement';
import { PHYSICS } from '../src/core/config';
import { createBody, stepBody } from '../src/physics/body';
import type { Hit } from '../src/physics/raycast';
import { imageId, parseWorld, serialize } from '../src/storage/format';
import { World, type PlacedBlock } from '../src/world/world';

const floor = (x: number, y: number, z: number): Hit => ({ block: null, place: { x, y, z } });
const on = (x: number, y: number, z: number): Hit => ({ block: { x, y, z }, place: { x, y: y + 1, z } });

function setup(id: string, player = { x: 20, y: 0, z: 20 }) {
  const world = new World(128, 64);
  let selected = id;
  const editor = new Editor(world, () => selected, () => player, () => 0);
  return { world, editor, select: (next: string) => (selected = next) };
}

describe('door', () => {
  const walk = (world: World) => {
    const body = createBody(0.5, 0, 3);
    for (let i = 0; i < 90; i++) stepBody(body, { x: 0, z: -1, run: false, jump: false }, PHYSICS.step, world.bounds, world.solidsIn);
    return body.z;
  };

  it('is two cells, blocks when closed, lets through when open, and is removed whole', () => {
    const { world, editor } = setup('door_wood');
    editor.primary(floor(0, 0, 0));
    expect(world.get(0, 1, 0)?.id).toBe('door_wood');
    expect(walk(world)).toBeGreaterThan(1);
    editor.interact(on(0, 1, 0));
    expect([world.get(0, 0, 0)!.state! & DOOR_OPEN, world.get(0, 1, 0)!.state! & DOOR_OPEN]).toEqual([1, 1]);
    expect(walk(world)).toBeLessThan(0);
    editor.secondary(on(0, 0, 0));
    expect(world.all()).toEqual([]);
    editor.undo();
    expect(world.all()).toHaveLength(2);
  });
});

describe('painting', () => {
  it('places with the brush colour and repaints with undo', () => {
    const { world, editor } = setup('cube_paint');
    editor.brush.color = 4;
    editor.primary(floor(0, 0, 0));
    editor.brush.color = 9;
    editor.paint(on(0, 0, 0));
    expect(world.get(0, 0, 0)!.color).toBe(9);
    editor.undo();
    expect(world.get(0, 0, 0)!.color).toBe(4);
  });
});

describe('surfaces and pictures', () => {
  it('sticks to the aimed face and does not block movement', () => {
    expect(faceFor(floor(0, 0, 0))).toBe(0);
    expect(faceFor({ block: { x: 0, y: 3, z: 0 }, place: { x: 0, y: 2, z: 0 } })).toBe(1);
    expect(faceFor({ block: { x: 0, y: 0, z: 0 }, place: { x: 0, y: 0, z: 1 } })).toBe(2);
    expect(faceFor({ block: { x: 1, y: 0, z: 0 }, place: { x: 0, y: 0, z: 0 } })).toBe(5);
    const { world, editor } = setup('panel_picture', { x: 0.5, y: 0, z: 0.5 });
    editor.primary(floor(0, 0, 0));
    expect(world.pictures.size).toBe(1);
    expect(world.solidsIn({ minX: 0, minY: 0, minZ: 0, maxX: 0.9, maxY: 1, maxZ: 0.9 })).toEqual([]);
  });

  it('faces the viewer on every surface and turns walls with the group', () => {
    for (let face = 0; face < 6; face++) {
      const { out, right, up } = axes(face as Face, 1);
      const normal = [right.y * up.z - right.z * up.y, right.z * up.x - right.x * up.z, right.x * up.y - right.y * up.x];
      expect(normal.map((n) => n + 0)).toEqual([-out.x + 0, -out.y + 0, -out.z + 0]);
    }
    expect([2, 3, 4, 5].map((f) => rotateFace(f as Face))).toEqual([3, 4, 5, 2]);
    expect(rotateFace(1)).toBe(1);
  });

  const wall = (x: number, y: number, image = 'art:sunset'): [string, PlacedBlock] =>
    [`${x},${y},0`, { id: 'panel_picture', x, y, z: 0, rotation: (x % 4 + 4) % 4 as 0, face: 2, image }];

  it('stretches one picture over the whole connected area', () => {
    const [mural, ...rest] = findMurals(new Map([wall(0, 0), wall(1, 0), wall(2, 0), wall(2, 1)]));
    expect(rest).toEqual([]);
    expect([mural.width, mural.height]).toEqual([3, 2]);
    expect(mural.tiles.map((t) => [t.u, t.v]).sort()).toEqual([[0, 0], [1, 0], [2, 0], [2, 1]]);
  });

  it('keeps separate areas and different pictures apart', () => {
    expect(findMurals(new Map([wall(0, 0), wall(2, 0), wall(3, 0, 'art:hills')]))).toHaveLength(3);
  });
});

describe('format v2', () => {
  const data = 'data:image/jpeg;base64,AAAA';
  const id = imageId(data);
  const blocks: PlacedBlock[] = [
    { id: 'panel_picture', x: 0, y: 0, z: 0, rotation: 0, face: 2, image: id },
    { id: 'cube_paint', x: 1, y: 0, z: 0, rotation: 0, color: 15 },
    { id: 'door_wood', x: 2, y: 0, z: 0, rotation: 1, state: 3 },
  ];

  it('round-trips properties and only used pictures', () => {
    const parsed = parseWorld(serialize('a', blocks, { [id]: data, 'img:unused': data }));
    expect(parsed.blocks).toEqual(blocks);
    expect(parsed.images).toEqual({ [id]: data });
  });

  it('still reads version 1 files', () => {
    const old = JSON.stringify({ app: 'joudcraft', formatVersion: 1, name: 'old', blocks: [['cube_wood', 0, 0, 0, 0]] });
    expect(parseWorld(old).blocks).toHaveLength(1);
  });

  const file = (rows: unknown[], images: object = {}) =>
    JSON.stringify({ app: 'joudcraft', formatVersion: 2, name: 'a', blocks: rows, images });
  it.each([
    file([['cube_paint', 0, 0, 0, 0]]),
    file([['cube_paint', 0, 0, 0, 0, { color: 16 }]]),
    file([['cube_wood', 0, 0, 0, 0, { color: 1 }]]),
    file([['panel_picture', 0, 0, 0, 0, { face: 0, image: 'img:missing' }]]),
    file([], { 'img:x': 'https://example.com/a.png' }),
    file([], { [imageId('data:image/svg+xml;base64,AAAA')]: 'data:image/svg+xml;base64,AAAA' }),
    file([], { 'img:wrong': data }),
  ])('rejects invalid input %#', (text) => {
    expect(() => parseWorld(text)).toThrow();
  });
});

describe('aiming at a surface', () => {
  it('never leaves a block floating in front of it', () => {
    const { world, editor, select } = setup('panel_picture');
    editor.primary(floor(0, 0, 0));
    select('cube_wood');
    editor.primary(on(0, 0, 0));
    expect(world.all()).toHaveLength(1);
    expect(editor.canBuild(editor.preview(on(0, 0, 0)))).toBe(false);
  });
});
