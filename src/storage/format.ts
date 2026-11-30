import { BUILTIN_IMAGES, PALETTE } from '../blocks/palette';
import { getBlock, type BlockDef } from '../blocks/registry';
import type { Rotation } from '../blocks/shapes';
import { PLATFORM } from '../core/config';
import { platformBounds } from '../world/platform';
import type { PlacedBlock } from '../world/world';

export const FORMAT_VERSION = 2;
export const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const MAX_IMAGES = 100;
export const MAX_FILE_BYTES = 40 * 1024 * 1024;
export const MAX_NAME = 60;

type Extra = { color?: number; face?: number; image?: string; state?: number };
export type BlockRow = [id: string, x: number, y: number, z: number, rotation: number, extra?: Extra];
/** Picture id to data URL. */
export type Images = Record<string, string>;

export interface WorldFile {
  app: 'joudcraft';
  formatVersion: number;
  name: string;
  settings: { size: number; height: number };
  blocks: BlockRow[];
  images: Images;
}

export type ImportReason = 'notJson' | 'notWorld' | 'newerVersion' | 'badBlock' | 'tooLarge';

export class ImportError extends Error {
  constructor(readonly reason: ImportReason) {
    super(reason);
  }
}

/** Upgrades from older versions: migrations[1] turns a v1 file into v2, and so on. */
const migrations: Record<number, (file: Record<string, unknown>) => Record<string, unknown>> = {
  // v2 added colours, surfaces, doors and pictures; v1 blocks are unchanged.
  1: (file) => ({ ...file, images: {} }),
};

/** Content-derived id, so equal pictures are stored once and none can be overwritten. */
export function imageId(data: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < data.length; i++) {
    const c = data.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b, 33) ^ c;
  }
  return `img:${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${data.length.toString(36)}`;
}

export const toRow = ({ id, x, y, z, rotation, ...extra }: PlacedBlock): BlockRow =>
  Object.keys(extra).length ? [id, x, y, z, rotation, extra] : [id, x, y, z, rotation];

export const fromRow = ([id, x, y, z, rotation, extra]: BlockRow): PlacedBlock =>
  ({ ...(extra as Partial<PlacedBlock>), id, x, y, z, rotation: rotation as Rotation });

export function serialize(name: string, blocks: PlacedBlock[], images: Images = {}): string {
  const file: WorldFile = {
    app: 'joudcraft',
    formatVersion: FORMAT_VERSION,
    name,
    settings: { size: PLATFORM.size, height: PLATFORM.height },
    blocks: blocks.map(toRow),
    // Only pictures actually used travel with the file.
    images: Object.fromEntries(blocks.flatMap((b) =>
      b.image && images[b.image] ? [[b.image, images[b.image]]] : [])),
  };
  return JSON.stringify(file);
}

const inRange = (value: unknown, count: number) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;

/** Exactly the properties this kind of block needs, each within range. */
function validExtra(def: BlockDef, extra: unknown, images: Images): boolean {
  const rules: Record<string, (value: unknown) => boolean> = {};
  if (def.material === 'paint') rules.color = (v) => inRange(v, PALETTE.length);
  if (def.material === 'picture') {
    rules.image = (v) => typeof v === 'string'
      && ((BUILTIN_IMAGES as readonly string[]).includes(v) || Object.hasOwn(images, v));
  }
  if (def.shape === 'panel') rules.face = (v) => inRange(v, 6);
  if (def.shape === 'door') rules.state = (v) => inRange(v, 4);
  const given = (extra ?? {}) as Record<string, unknown>;
  if (typeof given !== 'object' || Array.isArray(given)) return false;
  return Object.keys(given).length === Object.keys(rules).length
    && Object.entries(rules).every(([name, valid]) => Object.hasOwn(given, name) && valid(given[name]));
}

function parseImages(value: unknown): Images {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ImportError('notWorld');
  const entries = Object.entries(value);
  if (entries.length > MAX_IMAGES) throw new ImportError('tooLarge');
  for (const [id, data] of entries) {
    // Raster data URLs only: no SVG, no remote addresses.
    if (typeof data !== 'string' || data.length > MAX_IMAGE_CHARS
      || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(data) || imageId(data) !== id) {
      throw new ImportError('badBlock');
    }
  }
  return value as Images;
}

function isRow(row: unknown, images: Images): row is BlockRow {
  if (!Array.isArray(row) || row.length < 5 || row.length > 6) return false;
  const [id, x, y, z, rotation, extra] = row;
  if (typeof id !== 'string' || ![x, y, z].every(Number.isInteger)) return false;
  if (![0, 1, 2, 3].includes(rotation)) return false;
  let def: BlockDef;
  try {
    def = getBlock(id);
  } catch {
    return false;
  }
  if (!validExtra(def, extra, images)) return false;
  const b = platformBounds(PLATFORM.size);
  return x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ && y >= 0 && y < PLATFORM.height;
}

/** Validates the whole file before anything is written. */
export function parseWorld(text: string): { name: string; blocks: PlacedBlock[]; images: Images } {
  if (text.length > MAX_FILE_BYTES) throw new ImportError('tooLarge');
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('notJson');
  }
  if (data?.app !== 'joudcraft' || !Number.isInteger(data.formatVersion)) throw new ImportError('notWorld');
  let version = data.formatVersion as number;
  if (version > FORMAT_VERSION) throw new ImportError('newerVersion');
  for (; version < FORMAT_VERSION; version++) {
    const upgrade = migrations[version];
    if (!upgrade) throw new ImportError('notWorld');
    data = upgrade(data);
  }
  if (version !== FORMAT_VERSION || typeof data.name !== 'string' || !Array.isArray(data.blocks)) {
    throw new ImportError('notWorld');
  }

  const images = parseImages(data.images);
  const seen = new Set<string>();
  const blocks = data.blocks.map((row: unknown) => {
    if (!isRow(row, images)) throw new ImportError('badBlock');
    seen.add(`${row[1]},${row[2]},${row[3]}`);
    return fromRow(row);
  });
  if (seen.size !== blocks.length) throw new ImportError('badBlock');
  return { name: data.name.trim().slice(0, MAX_NAME) || 'World', blocks, images };
}
