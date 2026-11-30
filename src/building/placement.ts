import { PLAYER } from '../core/config';
import { overlaps, type AABB } from '../physics/aabb';
import { getBlock } from '../blocks/registry';
import type { Face, Rotation } from '../blocks/shapes';
import type { Hit } from '../physics/raycast';
import { blockBoxes, type Cell, type Vec, type World } from '../world/world';

/** Turns the block to face the player, plus the manual offset chosen with R. */
export function rotationFor(yaw: number, offset: number): Rotation {
  const quadrant = Math.round(yaw / (Math.PI / 2));
  return ((((quadrant + offset) % 4) + 4) % 4) as Rotation;
}

/** A surface sticks to whatever face was aimed at. */
export function faceFor({ block, place }: Hit): Face {
  if (!block) return 0;
  const dx = block.x - place.x, dy = block.y - place.y, dz = block.z - place.z;
  if (dy) return dy < 0 ? 0 : 1;
  if (dz) return dz < 0 ? 2 : 4;
  return dx < 0 ? 3 : 5;
}

export function playerBox({ x, y, z }: Vec): AABB {
  const w = PLAYER.halfWidth;
  return { minX: x - w, maxX: x + w, minY: y, maxY: y + PLAYER.height, minZ: z - w, maxZ: z + w };
}

export function canPlace(world: World, at: Vec, cell: Cell, player: Vec): boolean {
  if (!world.contains(at) || world.get(at.x, at.y, at.z)) return false;
  if (!getBlock(cell.id).solid) return true;
  const body = playerBox(player);
  return !blockBoxes(cell, at.x, at.y, at.z).some((box) => overlaps(box, body));
}
