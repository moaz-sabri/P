import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { chunkKey, type PlacedBlock } from '../world/world';
import { FORMAT_VERSION, fromRow, toRow, type BlockRow, type Images } from './format';

export interface PlayerState { x: number; y: number; z: number; yaw: number; pitch: number; }

export interface WorldMeta {
  id: string;
  name: string;
  updatedAt: number;
  openedAt: number;
  version: number;
  player?: PlayerState;
}

interface Schema extends DBSchema {
  worlds: { key: string; value: WorldMeta };
  images: { key: string; value: { id: string; data: string } };
  chunks: { key: [string, string]; value: { worldId: string; key: string; blocks: BlockRow[] } };
}

/** Block rows of the chunks to write; an empty list deletes the chunk. */
export type ChunkWrites = Map<string, PlacedBlock[]>;

const chunksOf = (worldId: string) => IDBKeyRange.bound([worldId, ''], [worldId, '￿']);

export class WorldRepository {
  private constructor(private readonly db: IDBPDatabase<Schema>) {}

  static async open(name = 'joudcraft'): Promise<WorldRepository> {
    const db = await openDB<Schema>(name, 2, {
      upgrade(database, from) {
        if (from < 1) {
          database.createObjectStore('worlds', { keyPath: 'id' });
          database.createObjectStore('chunks', { keyPath: ['worldId', 'key'] });
        }
        database.createObjectStore('images', { keyPath: 'id' });
      },
      // Let a newer version of the game upgrade instead of waiting on this tab.
      blocking() {
        db.close();
      },
    });
    return new WorldRepository(db);
  }

  async images(): Promise<Images> {
    return Object.fromEntries((await this.db.getAll('images')).map((i) => [i.id, i.data]));
  }

  async saveImage(id: string, data: string): Promise<void> {
    await this.db.put('images', { id, data });
  }

  async list(): Promise<WorldMeta[]> {
    return (await this.db.getAll('worlds')).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id: string): Promise<WorldMeta | undefined> {
    return this.db.get('worlds', id);
  }

  async create(name: string, blocks: PlacedBlock[] = []): Promise<WorldMeta> {
    const now = Date.now();
    // randomUUID needs a secure context, which a phone on the local network lacks.
    const id = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const meta: WorldMeta = { id, name, updatedAt: now, openedAt: now, version: FORMAT_VERSION };
    const chunks: ChunkWrites = new Map();
    for (const block of blocks) {
      const key = chunkKey(block.x, block.y, block.z);
      const list = chunks.get(key);
      if (list) list.push(block);
      else chunks.set(key, [block]);
    }
    await this.save(meta, chunks);
    return meta;
  }

  /** Metadata and changed chunks are written in one transaction. */
  async save(meta: WorldMeta, chunks: ChunkWrites = new Map()): Promise<void> {
    const tx = this.db.transaction(['worlds', 'chunks'], 'readwrite');
    const store = tx.objectStore('chunks');
    const writes: Promise<unknown>[] = [tx.objectStore('worlds').put(meta)];
    for (const [key, blocks] of chunks) {
      writes.push(blocks.length
        ? store.put({ worldId: meta.id, key, blocks: blocks.map(toRow) })
        : store.delete([meta.id, key]));
    }
    await Promise.all([...writes, tx.done]);
  }

  async blocks(id: string): Promise<PlacedBlock[]> {
    const chunks = await this.db.getAll('chunks', chunksOf(id));
    return chunks.flatMap((chunk) => chunk.blocks.map(fromRow));
  }

  async rename(id: string, name: string): Promise<void> {
    const meta = await this.get(id);
    if (meta) await this.db.put('worlds', { ...meta, name, updatedAt: Date.now() });
  }

  async delete(id: string): Promise<void> {
    const tx = this.db.transaction(['worlds', 'chunks'], 'readwrite');
    await Promise.all([
      tx.objectStore('worlds').delete(id),
      tx.objectStore('chunks').delete(chunksOf(id)),
      tx.done,
    ]);
  }
}
