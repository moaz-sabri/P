import { describe, expect, it } from 'vitest';
import { BLOCKS } from '../src/blocks/registry';
import { rotateBox, SHAPE_BOXES, type Rotation } from '../src/blocks/shapes';
import { canPlace, rotationFor } from '../src/building/placement';
import { PHYSICS } from '../src/core/config';
import { createBody, stepBody } from '../src/physics/body';
import { raycast } from '../src/physics/raycast';
import { World, type Cell } from '../src/world/world';

const cube: Cell = { id: 'cube_wood', rotation: 0 };
const newWorld = () => new World(128, 64);
const far = { x: 20, y: 0, z: 20 };

describe('blocks', () => {
  it('has unique ids', () => {
    expect(new Set(BLOCKS.map((b) => b.id)).size).toBe(BLOCKS.length);
  });

  it('rotates the stair upper step with the +Y turn', () => {
    const upper = SHAPE_BOXES.stair[1];
    expect(rotateBox(upper, 1)).toEqual([0, 0.5, 0, 0.5, 1, 1]); // faces -X
    expect(rotateBox(upper, 2)).toEqual([0, 0.5, 0.5, 1, 1, 1]); // faces +Z
    expect(rotateBox(upper, 3)).toEqual([0.5, 0.5, 0, 1, 1, 1]); // faces +X
  });

  it('derives rotation from the view direction and the offset', () => {
    expect(rotationFor(0, 0)).toBe(0);
    expect(rotationFor(-Math.PI / 2, 0)).toBe(3);
    expect(rotationFor(2 * Math.PI, 5)).toBe(1);
  });
});

describe('placement', () => {
  it('rejects outside the platform, occupied cells and the player', () => {
    const w = newWorld();
    expect(canPlace(w, { x: 63, y: 0, z: 0 }, cube, far)).toBe(true);
    expect(canPlace(w, { x: 64, y: 0, z: 0 }, cube, far)).toBe(false);
    expect(canPlace(w, { x: 0, y: 64, z: 0 }, cube, far)).toBe(false);
    expect(canPlace(w, { x: 0, y: 1, z: 0 }, cube, { x: 0.5, y: 0, z: 0.5 })).toBe(false);
    w.set({ x: 1, y: 0, z: 1 }, cube);
    expect(canPlace(w, { x: 1, y: 0, z: 1 }, cube, far)).toBe(false);
  });

  it('removes blocks and reports changed chunks once', () => {
    const w = newWorld();
    w.set({ x: -1, y: 0, z: 0 }, cube);
    expect(w.takeDirty()).toEqual(['-1,0,0']);
    w.remove({ x: -1, y: 0, z: 0 });
    w.remove({ x: -1, y: 0, z: 0 });
    expect(w.takeDirty()).toEqual(['-1,0,0']);
    expect(w.get(-1, 0, 0)).toBeUndefined();
  });
});

describe('raycast', () => {
  const eye = { x: 0.5, y: 1.6, z: 0.5 };

  it('hits the floor', () => {
    expect(raycast(newWorld(), eye, { x: 0, y: -1, z: 0 }, 8)).toEqual({ block: null, place: { x: 0, y: 0, z: 0 } });
    const d = Math.SQRT1_2;
    expect(raycast(newWorld(), eye, { x: 0, y: -d, z: -d }, 8)?.place).toEqual({ x: 0, y: 0, z: -2 });
  });

  it('returns the face neighbour of a block and respects reach', () => {
    const w = newWorld();
    w.set({ x: 0, y: 1, z: -4 }, cube);
    const forward = { x: 0, y: 0, z: -1 };
    expect(raycast(w, eye, forward, 8)).toEqual({ block: { x: 0, y: 1, z: -4 }, place: { x: 0, y: 1, z: -3 } });
    expect(raycast(w, eye, forward, 2)).toBeNull();
  });
});

describe('walking on shapes', () => {
  for (const id of ['stair_stone', 'ramp_wood']) {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      it(`climbs ${id} rotation ${rotation}`, () => {
        const w = newWorld();
        w.set({ x: 0, y: 0, z: 0 }, { id, rotation });
        // Rotation 0 rises towards -Z; each step turns that by +90°.
        const dir = [{ x: 0, z: -1 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 1, z: 0 }][rotation];
        const body = createBody(0.5 - dir.x * 2, 0, 0.5 - dir.z * 2);
        let highest = 0;
        for (let i = 0; i < 90; i++) {
          stepBody(body, { ...dir, run: false, jump: false }, PHYSICS.step, w.bounds, w.solidsIn);
          highest = Math.max(highest, body.y);
        }
        expect(highest).toBeCloseTo(1);
      });
    }
  }

  it('is blocked by a full cube', () => {
    const w = newWorld();
    w.set({ x: 0, y: 0, z: 0 }, cube);
    const body = createBody(0.5, 0, 3);
    for (let i = 0; i < 90; i++) stepBody(body, { x: 0, z: -1, run: false, jump: false }, PHYSICS.step, w.bounds, w.solidsIn);
    expect(body.z).toBeCloseTo(1.3);
  });
});
