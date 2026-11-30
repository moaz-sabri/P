import { BufferGeometry, Color, Euler, Matrix4, MeshStandardMaterial } from 'three';
import { PALETTE } from '../blocks/palette';
import type { BlockDef, Material } from '../blocks/registry';
import { geometryKey, type GeometryKey } from '../blocks/shapes';
import type { PlacedBlock } from '../world/world';
import { shapeGeometry } from './geometry';
import { blockTexture } from './textures';

const geometries = new Map<GeometryKey, BufferGeometry>();
const materials = new Map<Material, MeshStandardMaterial>();
export const colors = PALETTE.map((hex) => new Color(hex));

export const isTransparent = (material: Material) => material === 'glass' || material === 'pane';

/** Geometries and materials are created once and shared by every instance. */
export function assetsFor({ shape, material }: BlockDef, state = 0) {
  const key = geometryKey(shape, state);
  let geometry = geometries.get(key);
  if (!geometry) geometries.set(key, (geometry = shapeGeometry(key)));
  let surface = materials.get(material);
  if (!surface) {
    const map = blockTexture(material);
    surface = new MeshStandardMaterial({
      map,
      roughness: material === 'metal' ? 0.45 : 0.9,
      metalness: material === 'metal' ? 0.35 : 0,
      transparent: isTransparent(material),
      depthWrite: !isTransparent(material),
      ...(material === 'lamp' ? { emissive: '#ffd79a', emissiveMap: map, emissiveIntensity: 1.1 } : {}),
    });
    materials.set(material, surface);
  }
  return { geometry, material: surface };
}

const turn = new Euler();
const wall = new Matrix4();

/** Places a geometry centred on its cell, turned by rotation or stuck to a face. */
export function cellMatrix(block: PlacedBlock, matrix: Matrix4): Matrix4 {
  const { face, rotation } = block;
  if (face === undefined) matrix.makeRotationY(rotation * (Math.PI / 2));
  else if (face < 2) matrix.makeRotationFromEuler(turn.set(face * Math.PI, 0, 0));
  else matrix.makeRotationY((face - 2) * (Math.PI / 2)).multiply(wall.makeRotationX(Math.PI / 2));
  return matrix.setPosition(block.x + 0.5, block.y + 0.5, block.z + 0.5);
}
