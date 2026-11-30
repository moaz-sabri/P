import { PHYSICS, PLAYER } from '../core/config';
import type { Bounds } from '../world/platform';
import { overlaps, type AABB, type SolidQuery } from './aabb';

export interface Body {
  /** Feet position (centre of the base). */
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  onGround: boolean;
  coyote: number;
  /** True from a jump until landing; only then can a wall be climbed. */
  jumped: boolean;
}

/** Movement wish: horizontal direction in world space, length <= 1. */
export interface Intent {
  x: number;
  z: number;
  run: boolean;
  jump: boolean;
}

type Axis = 'x' | 'y' | 'z';

export function createBody(x = 0, y = 0, z = 0): Body {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, coyote: 0, jumped: false };
}

function boxOf(b: Body): AABB {
  const w = PLAYER.halfWidth;
  return {
    minX: b.x - w, maxX: b.x + w,
    minY: b.y, maxY: b.y + PLAYER.height,
    minZ: b.z - w, maxZ: b.z + w,
  };
}

function hits(b: Body, solids: SolidQuery): AABB[] {
  const box = boxOf(b);
  return solids(box).filter((s) => overlaps(box, s));
}

/** Moves along one axis and stops flush against whatever is hit. Returns true if blocked. */
function moveAxis(b: Body, axis: Axis, delta: number, solids: SolidQuery): boolean {
  if (delta === 0) return false;
  b[axis] += delta;
  const found = hits(b, solids);
  if (found.length === 0) return false;
  const key = axis.toUpperCase() as 'X' | 'Y' | 'Z';
  const before = axis === 'y' ? (delta > 0 ? PLAYER.height : 0) : PLAYER.halfWidth * Math.sign(delta);
  b[axis] = delta > 0
    ? Math.min(...found.map((s) => s[`min${key}`])) - before
    : Math.max(...found.map((s) => s[`max${key}`])) - before;
  return true;
}

/** Horizontal move that steps up low ledges. Returns true if a wall stopped it. */
function moveHorizontal(b: Body, axis: 'x' | 'z', delta: number, solids: SolidQuery): boolean {
  const start = { ...b };
  if (!moveAxis(b, axis, delta, solids)) return false;
  if (start.onGround) {
    const raised = { ...start, y: start.y + PHYSICS.stepHeight };
    if (hits(raised, solids).length === 0) {
      moveAxis(raised, axis, delta, solids);
      moveAxis(raised, 'y', -PHYSICS.stepHeight, solids);
      if (Math.abs(raised[axis] - start[axis]) > Math.abs(b[axis] - start[axis]) + 1e-6) {
        b.x = raised.x; b.y = raised.y; b.z = raised.z;
        return false;
      }
    }
  }
  b[axis === 'x' ? 'vx' : 'vz'] = 0;
  return true;
}

export function stepBody(b: Body, intent: Intent, dt: number, bounds: Bounds, solids: SolidQuery): void {
  const speed = intent.run ? PHYSICS.runSpeed : PHYSICS.walkSpeed;
  const accel = b.onGround ? PHYSICS.groundAccel : PHYSICS.airAccel;
  const blend = 1 - Math.exp(-accel * dt);
  b.vx += (intent.x * speed - b.vx) * blend;
  b.vz += (intent.z * speed - b.vz) * blend;

  b.coyote = b.onGround ? PHYSICS.coyoteTime : Math.max(0, b.coyote - dt);
  if (intent.jump && b.coyote > 0) {
    b.vy = Math.sqrt(2 * PHYSICS.gravity * PHYSICS.jumpHeight);
    b.coyote = 0;
    b.onGround = false;
    b.jumped = true;
  }
  b.vy = Math.max(b.vy - PHYSICS.gravity * dt, -PHYSICS.maxFallSpeed);

  const wallX = moveHorizontal(b, 'x', b.vx * dt, solids);
  const wallZ = moveHorizontal(b, 'z', b.vz * dt, solids);
  // Jumping into a wall and keeping pushing climbs it all the way over the top.
  if (b.jumped && (wallX || wallZ)) b.vy = Math.max(b.vy, PHYSICS.climbSpeed);

  const w = PLAYER.halfWidth;
  b.x = Math.min(Math.max(b.x, bounds.minX + w), bounds.maxX - w);
  b.z = Math.min(Math.max(b.z, bounds.minZ + w), bounds.maxZ - w);

  const falling = b.vy <= 0;
  const blocked = moveAxis(b, 'y', b.vy * dt, solids);
  b.onGround = falling && blocked;
  if (blocked) b.vy = 0;
  if (b.onGround) b.jumped = false;

  // The platform surface is the floor at y = 0.
  if (b.y <= 0) {
    b.y = 0;
    b.vy = 0;
    b.onGround = true;
    b.jumped = false;
  }
}
