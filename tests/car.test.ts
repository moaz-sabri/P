import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../src/core/config';
import { overlaps, type AABB, type SolidQuery } from '../src/physics/aabb';
import { CAR, createCar, stepCar, type Car, type Drive } from '../src/vehicle/car';
import { platformBounds } from '../src/world/platform';

const bounds = platformBounds(128);
const world = (...boxes: AABB[]): SolidQuery => (region) => boxes.filter((b) => overlaps(b, region));
/** A slab across the road, ahead of a car at the origin (forward is -z). */
const barrier = (height: number, depth = 1): AABB =>
  ({ minX: -5, maxX: 5, minY: 0, maxY: height, minZ: -8 - depth, maxZ: -8 });

function run(car: Car, drive: Partial<Drive>, seconds: number, solids = world()): number {
  let hit = 0;
  for (let t = 0; t < seconds; t += PHYSICS.step)
    hit = Math.max(hit, stepCar(car, { throttle: 0, steer: 0, ...drive }, PHYSICS.step, bounds, solids));
  return hit;
}

describe('car physics', () => {
  it('accelerates up to the top speed and rolls to a stop', () => {
    const car = createCar(0, 0, 40);
    run(car, { throttle: 1 }, 3);
    expect(car.speed).toBeCloseTo(CAR.maxSpeed);
    expect(car.z).toBeLessThan(25);
    run(car, {}, 6);
    expect(car.speed).toBe(0);
  });

  it('turns right only while moving', () => {
    const car = createCar();
    run(car, { steer: 1 }, 1);
    expect(car.heading).toBe(0);
    run(car, { throttle: 1, steer: 1 }, 1);
    expect(car.heading).toBeLessThan(0);
    expect(car.x).toBeGreaterThan(0);
  });

  it('stops and bounces at a wall', () => {
    const car = createCar();
    expect(run(car, { throttle: 1 }, 3, world(barrier(3)))).toBeGreaterThan(3);
    expect(car.z - CAR.axle - CAR.half).toBeGreaterThanOrEqual(-8);
  });

  it('climbs a slab and falls back to the floor', () => {
    const car = createCar();
    let peak = 0;
    for (let i = 0; i < 240; i++) {
      stepCar(car, { throttle: 1, steer: 0 }, PHYSICS.step, bounds, world(barrier(0.5)));
      peak = Math.max(peak, car.y);
    }
    expect(peak).toBeCloseTo(0.5, 1);
    expect(car.z).toBeLessThan(-11);
    expect(car.y).toBe(0);
  });

  it('stays inside the platform', () => {
    const car = createCar();
    run(car, { throttle: 1 }, 20);
    expect(car.z - CAR.axle - CAR.half).toBeGreaterThanOrEqual(bounds.minZ);
  });
});
