import type { Face, Rotation } from '../blocks/shapes';
import type { PlacedBlock, Vec } from '../world/world';

const v = (x: number, y: number, z: number): Vec => ({ x, y, z });

const OUT: Record<Face, Vec> = {
  0: v(0, -1, 0), 1: v(0, 1, 0), 2: v(0, 0, -1), 3: v(-1, 0, 0), 4: v(0, 0, 1), 5: v(1, 0, 0),
};
const HEADING = [v(0, 0, -1), v(-1, 0, 0), v(0, 0, 1), v(1, 0, 0)];
const RIGHT = [v(1, 0, 0), v(0, 0, -1), v(-1, 0, 0), v(0, 0, 1)];

/** Picture axes as seen by someone looking at the surface. */
export function axes(face: Face, rotation: Rotation): { out: Vec; right: Vec; up: Vec } {
  const out = OUT[face];
  if (face >= 2) return { out, right: RIGHT[face - 2], up: v(0, 1, 0) };
  const heading = HEADING[rotation];
  const up = face === 0 ? heading : v(-heading.x || 0, 0, -heading.z || 0);
  return { out, right: RIGHT[rotation], up };
}

export interface Tile {
  block: PlacedBlock;
  /** Position inside the connected picture, in cells from its bottom-left. */
  u: number;
  v: number;
}

export interface Mural {
  image: string;
  face: Face;
  rotation: Rotation;
  width: number;
  height: number;
  tiles: Tile[];
}

const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const key = ({ x, y, z }: Vec) => `${x},${y},${z}`;

/** Wall pictures are always upright, so their rotation does not split them. */
const style = (b: PlacedBlock) => `${b.image}|${b.face}|${b.face! < 2 ? b.rotation : 0}`;

/** Groups touching surfaces with the same picture into one picture spanning them all. */
export function findMurals(pictures: ReadonlyMap<string, PlacedBlock>): Mural[] {
  const seen = new Set<PlacedBlock>();
  const murals: Mural[] = [];
  for (const start of pictures.values()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const rotation = (start.face! < 2 ? start.rotation : 0) as Rotation;
    const { right, up } = axes(start.face!, rotation);
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      const at = group[i];
      for (const [step, sign] of [[right, 1], [right, -1], [up, 1], [up, -1]] as const) {
        const next = pictures.get(key({ x: at.x + step.x * sign, y: at.y + step.y * sign, z: at.z + step.z * sign }));
        if (next && !seen.has(next) && style(next) === style(start)) {
          seen.add(next);
          group.push(next);
        }
      }
    }
    const us = group.map((b) => dot(b, right));
    const vs = group.map((b) => dot(b, up));
    const minU = us.reduce((a, b) => Math.min(a, b));
    const minV = vs.reduce((a, b) => Math.min(a, b));
    murals.push({
      image: start.image!,
      face: start.face!,
      rotation,
      width: us.reduce((a, b) => Math.max(a, b)) - minU + 1,
      height: vs.reduce((a, b) => Math.max(a, b)) - minV + 1,
      tiles: group.map((block, i) => ({ block, u: us[i] - minU, v: vs[i] - minV })),
    });
  }
  return murals;
}
