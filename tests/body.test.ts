import { describe, expect, it } from 'vitest';
import { PHYSICS, PLAYER } from '../src/core/config';
import { overlaps, type AABB, type SolidQuery } from '../src/physics/aabb';
import { createBody, stepBody, type Body, type Intent } from '../src/physics/body';
import { platformBounds } from '../src/world/platform';

const bounds = platformBounds(128);
const idle: Intent = { x: 0, z: 0, run: false, jump: false };
const world = (...boxes: AABB[]): SolidQuery => (region) => boxes.filter((b) => overlaps(b, region));
const box = (minX: number, minY: number, maxX: number, maxY: number): AABB =>
  ({ minX, minY, minZ: -5, maxX, maxY, maxZ: 5 });

function run(b: Body, intent: Partial<Intent>, seconds: number, solids = world()): void {
  for (let t = 0; t < seconds; t += PHYSICS.step) stepBody(b, { ...idle, ...intent }, PHYSICS.step, bounds, solids);
}

describe('player physics', () => {
  it('moves on all horizontal directions', () => {
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = createBody();
      run(b, { x, z }, 1);
      expect(Math.sign(Math.round(b.x))).toBe(x);
      expect(Math.sign(Math.round(b.z))).toBe(z);
    }
  });

  it('jumps to about jumpHeight, lands, and cannot jump in the air', () => {
    const b = createBody();
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      stepBody(b, { ...idle, jump: true && i < 30 }, PHYSICS.step, bounds, world());
      peak = Math.max(peak, b.y);
    }
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(PHYSICS.jumpHeight + 0.1);
    expect(b.y).toBe(0);
    expect(b.onGround).toBe(true);
  });

  it('never goes below the floor', () => {
    const b = createBody(0, 60, 0);
    b.onGround = false;
    run(b, {}, 5);
    expect(b.y).toBe(0);
  });

  it('stays inside the platform', () => {
    const b = createBody();
    run(b, { x: 1, z: 1, run: true }, 30);
    expect(b.x).toBeCloseTo(64 - PLAYER.halfWidth);
    expect(b.z).toBeCloseTo(64 - PLAYER.halfWidth);
  });

  it('is stopped by a wall', () => {
    const b = createBody();
    run(b, { x: 1 }, 3, world(box(2, 0, 3, 2)));
    expect(b.x).toBeCloseTo(2 - PLAYER.halfWidth);
  });

  it('climbs a tall wall to the top after jumping into it', () => {
    const wall = world(box(2, 0, 6, 8));
    const b = createBody();
    run(b, { x: 1 }, 1, wall);
    expect(b.y).toBe(0); // pushing alone does not climb
    stepBody(b, { ...idle, x: 1, jump: true }, PHYSICS.step, bounds, wall);
    run(b, { x: 1 }, 3, wall);
    expect(b.y).toBeCloseTo(8);
    expect(b.x).toBeGreaterThan(2);
    expect(b.onGround).toBe(true);
  });

  it('falls when the player stops pushing the wall', () => {
    const wall = world(box(2, 0, 6, 8));
    const b = createBody();
    run(b, { x: 1 }, 1, wall);
    stepBody(b, { ...idle, x: 1, jump: true }, PHYSICS.step, bounds, wall);
    run(b, { x: 1 }, 0.8, wall);
    expect(b.y).toBeGreaterThan(2);
    run(b, {}, 2, wall);
    expect(b.y).toBe(0);
  });

  it('climbs a half-height step', () => {
    const b = createBody();
    run(b, { x: 1 }, 1, world(box(2, 0, 20, 0.5)));
    expect(b.x).toBeGreaterThan(2);
    expect(b.y).toBeCloseTo(0.5);
  });

  it('lands on a block and is stopped by a ceiling', () => {
    const top = createBody(0, 3, 0);
    top.onGround = false;
    run(top, {}, 2, world(box(-1, 0, 1, 1)));
    expect(top.y).toBeCloseTo(1);

    const under = createBody();
    const ceiling = world(box(-1, 2, 1, 3));
    stepBody(under, { ...idle, jump: true }, PHYSICS.step, bounds, ceiling);
    for (let i = 0; i < 20; i++) {
      stepBody(under, idle, PHYSICS.step, bounds, ceiling);
      expect(under.y + PLAYER.height).toBeLessThanOrEqual(2 + 1e-9);
    }
  });
});
