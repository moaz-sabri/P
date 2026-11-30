import type { Cell, Vec, World } from '../world/world';

export interface Change { at: Vec; before?: Cell; after?: Cell; }

const LIMIT = 200;

/** Every edit is a list of cell changes, so undo and redo need no special cases. */
export class History {
  private done: Change[][] = [];
  private undone: Change[][] = [];

  /** Notified after a new edit, not on undo or redo. */
  onRun: (changes: Change[]) => void = () => {};

  constructor(private readonly world: World) {}

  run(changes: Change[]): void {
    if (changes.length === 0) return;
    this.write(changes, 'after');
    this.done.push(changes);
    if (this.done.length > LIMIT) this.done.shift();
    this.undone = [];
    this.onRun(changes);
  }

  clear(): void {
    this.done = [];
    this.undone = [];
  }

  undo(): boolean {
    const changes = this.done.pop();
    if (!changes) return false;
    this.write([...changes].reverse(), 'before');
    this.undone.push(changes);
    return true;
  }

  redo(): boolean {
    const changes = this.undone.pop();
    if (!changes) return false;
    this.write(changes, 'after');
    this.done.push(changes);
    return true;
  }

  private write(changes: Change[], side: 'before' | 'after'): void {
    for (const change of changes) {
      const cell = change[side];
      if (cell) this.world.set(change.at, cell);
      else this.world.remove(change.at);
    }
  }
}
