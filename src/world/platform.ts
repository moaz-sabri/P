/** Horizontal limits of the building area, kept apart from block data. */
export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function platformBounds(size: number): Bounds {
  const half = size / 2;
  return { minX: -half, maxX: half, minZ: -half, maxZ: half };
}
