import type { Shape } from './shapes';

export type Material = 'wood' | 'stone' | 'brick' | 'concrete' | 'metal' | 'glass'
  | 'pane' | 'paint' | 'lamp' | 'picture';
export const CATEGORIES = ['basic', 'geometry', 'openings', 'decor'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface BlockDef {
  id: string;
  shape: Shape;
  material: Material;
  category: Category;
  solid: boolean;
}

// Adding a block is one entry here.
const variants: Record<Shape, readonly Material[]> = {
  cube: ['wood', 'stone', 'brick', 'concrete', 'metal', 'glass', 'paint', 'lamp'],
  pillar: ['stone', 'wood', 'paint'],
  slab: ['wood', 'stone', 'paint'],
  stair: ['wood', 'stone', 'brick', 'paint'],
  ramp: ['wood', 'concrete'],
  door: ['wood'],
  window: ['pane'],
  fence: ['wood', 'stone'],
  panel: ['picture', 'paint', 'lamp'],
};

function categoryOf(shape: Shape, material: Material): Category {
  if (shape === 'door' || shape === 'window' || shape === 'fence') return 'openings';
  if (shape === 'panel' || material === 'paint' || material === 'lamp') return 'decor';
  return shape === 'cube' || shape === 'pillar' ? 'basic' : 'geometry';
}

export const BLOCKS: readonly BlockDef[] = (Object.keys(variants) as Shape[]).flatMap((shape) =>
  variants[shape].map((material): BlockDef => ({
    id: `${shape}_${material}`,
    shape,
    material,
    category: categoryOf(shape, material),
    // Surfaces are decoration on a face; they never block movement.
    solid: shape !== 'panel',
  })));

const byId = new Map(BLOCKS.map((b) => [b.id, b]));

export function getBlock(id: string): BlockDef {
  const def = byId.get(id);
  if (!def) throw new Error(`Unknown block: ${id}`);
  return def;
}
