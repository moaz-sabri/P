export type SaveState = 'saved' | 'pending' | 'saving' | 'error' | 'full';

const DEBOUNCE_MS = 1000;
const MAX_WAIT_MS = 5000;

/** Groups rapid edits into one write and retries what failed. */
export class AutoSave {
  state: SaveState = 'saved';
  savedAt: number | null = null;
  private changed = new Set<string>();
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private since = 0;
  private running: Promise<boolean> = Promise.resolve(true);

  constructor(private readonly write: (chunks: Set<string>) => Promise<void>,
    private readonly onState: () => void = () => {}) {}

  /** Call after a change; without a chunk only the world metadata is dirty. */
  mark(chunk?: string): void {
    if (chunk) this.changed.add(chunk);
    if (!this.dirty) this.since = Date.now();
    this.dirty = true;
    this.set('pending');
    clearTimeout(this.timer);
    // Continuous building must not postpone saving forever.
    const wait = Math.max(0, Math.min(DEBOUNCE_MS, this.since + MAX_WAIT_MS - Date.now()));
    this.timer = setTimeout(() => void this.flush(), wait);
  }

  /** Writes now. Resolves to false when the data could not be stored. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.running = this.running.then(() => this.run());
    return this.running;
  }

  reset(): void {
    clearTimeout(this.timer);
    this.changed.clear();
    this.dirty = false;
    this.savedAt = null;
    this.set('saved');
  }

  private async run(): Promise<boolean> {
    if (!this.dirty) return true;
    const chunks = this.changed;
    this.changed = new Set();
    this.dirty = false;
    this.set('saving');
    try {
      await this.write(chunks);
      this.savedAt = Date.now();
      this.set(this.dirty ? 'pending' : 'saved');
      return true;
    } catch (error) {
      console.error('Autosave failed', error);
      chunks.forEach((c) => this.changed.add(c));
      this.dirty = true;
      this.set((error as Error)?.name === 'QuotaExceededError' ? 'full' : 'error');
      return false;
    }
  }

  private set(state: SaveState): void {
    this.state = state;
    this.onState();
  }
}
