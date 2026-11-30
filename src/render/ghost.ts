import { BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Scene } from 'three';
import type { Region } from '../building/group';
import { getBlock } from '../blocks/registry';
import type { PlacedBlock } from '../world/world';
import { assetsFor, cellMatrix, colors } from './blockAssets';

const PREVIEW_LIMIT = 400;

/** Transparent previews of blocks about to be placed, and the selection frame. */
export function createGhost(scene: Scene) {
  const pool: Mesh<Mesh['geometry'], MeshBasicMaterial>[] = [];
  const group = new Group();
  const frame = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1)),
    new LineBasicMaterial({ color: '#ff7a2f', depthTest: false }),
  );
  frame.visible = false;
  scene.add(group, frame);

  return {
    show(blocks: PlacedBlock[], allowed: boolean): void {
      const count = Math.min(blocks.length, PREVIEW_LIMIT);
      while (pool.length < count) {
        const mesh = new Mesh(undefined, new MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }));
        mesh.matrixAutoUpdate = false;
        pool.push(mesh);
        group.add(mesh);
      }
      pool.forEach((mesh, i) => {
        mesh.visible = i < count;
        if (!mesh.visible) return;
        const block = blocks[i];
        const assets = assetsFor(getBlock(block.id), block.state);
        mesh.geometry = assets.geometry;
        if (mesh.material.map !== assets.material.map) {
          mesh.material.map = assets.material.map;
          mesh.material.needsUpdate = true;
        }
        if (!allowed) mesh.material.color.set('#ff4a3a');
        else if (block.color !== undefined) mesh.material.color.copy(colors[block.color]);
        else mesh.material.color.set('#ffffff');
        cellMatrix(block, mesh.matrix);
      });
      group.visible = true;
    },
    frame(region: Region | null): void {
      frame.visible = region !== null;
      if (!region) return;
      const { min, max } = region;
      frame.scale.set(max.x - min.x + 1.04, max.y - min.y + 1.04, max.z - min.z + 1.04);
      frame.position.set((min.x + max.x + 1) / 2, (min.y + max.y + 1) / 2, (min.z + max.z + 1) / 2);
    },
    hide(): void {
      group.visible = false;
    },
  };
}
