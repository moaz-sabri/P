import { getBlock } from '../blocks/registry';
import { DOOR_OPEN, DOOR_TOP } from '../blocks/shapes';
import { overlaps } from '../physics/aabb';
import type { Hit } from '../physics/raycast';
import { blockBoxes, type Cell, type PlacedBlock, type Vec, type World } from '../world/world';
import { blocksInRegion, normalize, regionOf, rotateGroup, type Region } from './group';
import { History, type Change } from './history';
import { canPlace, faceFor, playerBox, rotationFor } from './placement';
import { clampSize, SIZE_PRESETS, stampOffsets, type Size } from './stamp';

export type Mode = 'build' | 'select' | 'paste';

/** What the painter currently holds. */
export interface Brush { color: number; image: string; }

interface Clipboard {
  blocks: PlacedBlock[];
  /** Originals to remove on drop, when moving. */
  source: PlacedBlock[] | null;
}

const keyOf = ({ x, y, z }: Vec) => `${x},${y},${z}`;
const cellOf = ({ x, y, z, ...cell }: PlacedBlock): Cell => cell;
const removal = (b: PlacedBlock): Change => ({ at: { x: b.x, y: b.y, z: b.z }, before: cellOf(b) });

/** All building rules; keyboard, mouse and touch only call into this. */
export class Editor {
  mode: Mode = 'build';
  private history: History;
  private first: Vec | null = null;
  private second: Vec | null = null;
  private clipboard: Clipboard | null = null;
  private offset = 0;
  /** How wide and high one click builds. */
  size: Size = { width: 1, height: 1 };
  /** Something other than blocks standing there, such as the car. */
  occupied: (block: PlacedBlock) => boolean = () => false;

  constructor(
    private readonly world: World,
    private readonly selected: () => string,
    private readonly player: () => Vec,
    private readonly yaw: () => number,
    readonly brush: Brush = { color: 0, image: 'art:sunset' },
  ) {
    this.history = new History(world);
  }

  set onEdit(listener: (changes: Change[]) => void) {
    this.history.onRun = listener;
  }

  held(target: Hit | null = null): Cell {
    const { shape, material } = getBlock(this.selected());
    const cell: Cell = { id: this.selected(), rotation: rotationFor(this.yaw(), this.offset) };
    if (material === 'paint') cell.color = this.brush.color;
    if (material === 'picture') cell.image = this.brush.image;
    if (shape === 'panel') cell.face = target ? faceFor(target) : 0;
    if (shape === 'door') cell.state = 0;
    return cell;
  }

  /** Cells the held block would fill; a door is two cells high. */
  preview(target: Hit): PlacedBlock[] {
    const cell = this.held(target);
    // Nothing can rest on a surface: aim at one and the preview turns red on it.
    const aimed = target.block && this.world.get(target.block.x, target.block.y, target.block.z);
    const at = aimed && getBlock(aimed.id).shape === 'panel' ? target.block! : target.place;
    const bottom = { ...cell, ...at };
    const { shape } = getBlock(cell.id);
    if (shape !== 'door') {
      const flat = shape === 'panel' && cell.face! < 2;
      const all = stampOffsets(this.size, this.yaw(), flat)
        .map((o) => ({ ...cell, x: at.x + o.x, y: at.y + o.y, z: at.z + o.z }));
      // A large wall is trimmed to the free cells inside the platform.
      const free = all.filter((b) => canPlace(this.world, b, b, this.player()) && !this.occupied(b));
      return free.length ? free : all.filter((b) => this.world.contains(b));
    }
    return [bottom, { ...bottom, y: bottom.y + 1, state: DOOR_TOP }];
  }

  resize(width: number, height: number): void {
    this.size = { width: clampSize(this.size.width + width), height: clampSize(this.size.height + height) };
  }

  resetSize(): void {
    this.size = { width: 1, height: 1 };
  }

  nextSize(): void {
    const at = SIZE_PRESETS.findIndex((p) => p.width === this.size.width && p.height === this.size.height);
    this.size = { ...SIZE_PRESETS[(at + 1) % SIZE_PRESETS.length] };
  }

  canBuild(blocks: PlacedBlock[]): boolean {
    return blocks.length > 0 && blocks.every((b) => canPlace(this.world, b, b, this.player()) && !this.occupied(b));
  }

  /** Opens or closes the aimed door. */
  interact(target: Hit | null): void {
    const door = this.doorParts(target);
    if (!door.length) return;
    const next = door.map((b) => ({ ...b, state: b.state! ^ DOOR_OPEN }));
    const body = playerBox(this.player());
    // A door never closes on the player.
    if (next.some((b) => blockBoxes(b, b.x, b.y, b.z).some((box) => overlaps(box, body)))) return;
    this.history.run(next.map((b, i) => ({ at: { x: b.x, y: b.y, z: b.z }, before: cellOf(door[i]), after: cellOf(b) })));
  }

  /** Repaints the aimed block with the current colour. */
  paint(target: Hit | null): void {
    const at = target?.block;
    const block = at && this.world.get(at.x, at.y, at.z);
    if (!block || block.color === undefined || block.color === this.brush.color) return;
    this.history.run([{ at, before: cellOf(block), after: { ...cellOf(block), color: this.brush.color } }]);
  }

  private doorParts(target: Hit | null): PlacedBlock[] {
    const at = target?.block;
    const block = at && this.world.get(at.x, at.y, at.z);
    if (!block || getBlock(block.id).shape !== 'door') return [];
    const top = block.state! & DOOR_TOP;
    const other = this.world.get(block.x, block.y + (top ? -1 : 1), block.z);
    const paired = other && other.id === block.id && (other.state! & DOOR_TOP) !== top;
    return paired ? [block, other] : [block];
  }

  /** Selected region, including a live preview while the second corner is aimed. */
  region(target: Hit | null): Region | null {
    if (this.mode !== 'select' || !this.first) return null;
    const second = this.second ?? (target ? target.block ?? target.place : this.first);
    return regionOf(this.first, second);
  }

  hasSelection(): boolean {
    return this.mode === 'select' && this.second !== null;
  }

  /** Where the clipboard would land. */
  pasted(target: Hit): PlacedBlock[] {
    const { x, y, z } = target.place;
    return (this.clipboard?.blocks ?? []).map((b) => ({ ...b, x: b.x + x, y: b.y + y, z: b.z + z }));
  }

  canPaste(blocks: PlacedBlock[]): boolean {
    const freed = new Set((this.clipboard?.source ?? []).map(keyOf));
    const body = playerBox(this.player());
    return blocks.length > 0 && blocks.every((b) =>
      this.world.contains(b)
      && !this.occupied(b)
      && (!this.world.get(b.x, b.y, b.z) || freed.has(keyOf(b)))
      && !(getBlock(b.id).solid && blockBoxes(b, b.x, b.y, b.z).some((box) => overlaps(box, body))));
  }

  primary(target: Hit | null): void {
    if (!target) return;
    if (this.mode === 'build') {
      const blocks = this.preview(target);
      if (this.canBuild(blocks)) {
        this.history.run(blocks.map((b) => ({ at: { x: b.x, y: b.y, z: b.z }, after: cellOf(b) })));
      }
    } else if (this.mode === 'select') {
      const corner = { ...(target.block ?? target.place) };
      if (!this.first || this.second) {
        this.first = corner;
        this.second = null;
      } else this.second = corner;
    } else this.drop(target);
  }

  /** Removes a block while building; otherwise leaves the current tool. */
  secondary(target: Hit | null): void {
    if (this.mode !== 'build') return this.cancel();
    if (!target?.block) return;
    const { x, y, z } = target.block;
    const door = this.doorParts(target);
    this.history.run((door.length ? door : [this.world.get(x, y, z)!]).map(removal));
  }

  rotate(): void {
    if (this.mode === 'paste' && this.clipboard) this.clipboard.blocks = rotateGroup(this.clipboard.blocks);
    else this.offset = (this.offset + 1) % 4;
  }

  toggleSelect(): void {
    const enter = this.mode === 'build';
    this.cancel();
    if (enter) this.mode = 'select';
  }

  copy(): void {
    this.lift(false);
  }

  move(): void {
    this.lift(true);
  }

  deleteSelection(): void {
    if (!this.hasSelection()) return;
    this.history.run(this.selection().map(removal));
    this.cancel();
  }

  cancel(): void {
    this.mode = 'build';
    this.first = this.second = null;
    this.clipboard = null;
  }

  /** Forgets history and tools when another world is loaded. */
  reset(): void {
    this.cancel();
    this.resetSize();
    this.history.clear();
  }

  undo(): void {
    this.cancel();
    this.history.undo();
  }

  redo(): void {
    this.cancel();
    this.history.redo();
  }

  private selection(): PlacedBlock[] {
    return blocksInRegion(this.world, regionOf(this.first!, this.second!));
  }

  private lift(moving: boolean): void {
    if (!this.hasSelection()) return;
    const blocks = this.selection();
    if (blocks.length === 0) return;
    this.clipboard = { blocks: normalize(blocks), source: moving ? blocks : null };
    this.first = this.second = null;
    this.mode = 'paste';
  }

  private drop(target: Hit): void {
    const blocks = this.pasted(target);
    if (!this.canPaste(blocks)) return;
    const source = this.clipboard!.source;
    const changes = new Map<string, Change>((source ?? []).map((b) => [keyOf(b), removal(b)]));
    for (const b of blocks) {
      const at = { x: b.x, y: b.y, z: b.z };
      changes.set(keyOf(b), { at, before: changes.get(keyOf(b))?.before, after: cellOf(b) });
    }
    this.history.run([...changes.values()]);
    // A move happens once; a copy can be stamped again.
    if (source) this.cancel();
  }
}
