import type { World } from '../world/world';
import { AutoSave } from './autosave';
import { imageId, parseWorld, serialize, MAX_IMAGE_CHARS, MAX_NAME, type Images } from './format';
import type { ChunkWrites, PlayerState, WorldMeta, WorldRepository } from './repository';

/** The open world: loading, autosaving and managing the list. */
export class WorldSession {
  current: WorldMeta | null = null;
  readonly autosave: AutoSave;
  /** The player's own pictures, shared by all worlds. */
  images: Images = {};

  constructor(
    private readonly repo: WorldRepository,
    private readonly world: World,
    private readonly player: { get(): PlayerState; set(state?: PlayerState): void },
    /** Called after the world content was replaced. */
    private readonly onReplaced: () => void,
    onState: () => void = () => {},
  ) {
    this.autosave = new AutoSave((chunks) => this.write(chunks), onState);
    world.onChange = (chunk) => {
      if (this.current) this.autosave.mark(chunk);
    };
  }

  async loadImages(): Promise<void> {
    Object.assign(this.images, await this.repo.images());
  }

  async addImage(data: string): Promise<string> {
    if (data.length > MAX_IMAGE_CHARS) throw new Error('Image too large');
    const id = imageId(data);
    await this.repo.saveImage(id, data);
    this.images[id] = data;
    return id;
  }

  list(): Promise<WorldMeta[]> {
    return this.repo.list();
  }

  async openLast(): Promise<void> {
    const [last] = (await this.repo.list()).sort((a, b) => b.openedAt - a.openedAt);
    if (last) await this.open(last.id);
  }

  async open(id: string): Promise<void> {
    await this.leave();
    const meta = await this.repo.get(id);
    if (!meta) throw new Error(`Missing world: ${id}`);
    const blocks = await this.repo.blocks(id);
    this.world.load(blocks);
    this.current = { ...meta, openedAt: Date.now() };
    this.player.set(meta.player);
    this.onReplaced();
    await this.repo.save(this.current);
  }

  async create(name: string): Promise<void> {
    await this.open((await this.repo.create(name.slice(0, MAX_NAME))).id);
  }

  /** Always adds a new world, so nothing existing is replaced. */
  async import(text: string): Promise<void> {
    const { name, blocks, images } = parseWorld(text);
    for (const data of Object.values(images)) await this.addImage(data);
    await this.open((await this.repo.create(name, blocks)).id);
  }

  async export(id: string): Promise<{ name: string; json: string }> {
    if (id === this.current?.id) await this.autosave.flush();
    const meta = await this.repo.get(id);
    if (!meta) throw new Error(`Missing world: ${id}`);
    // The open world is read from memory, so export works even if saving fails.
    const blocks = id === this.current?.id ? this.world.all() : await this.repo.blocks(id);
    return { name: meta.name, json: serialize(meta.name, blocks, this.images) };
  }

  async rename(id: string, name: string): Promise<void> {
    const clean = name.trim().slice(0, MAX_NAME);
    if (!clean) return;
    if (id === this.current?.id) {
      this.current.name = clean;
      this.autosave.mark();
      await this.autosave.flush();
    } else await this.repo.rename(id, clean);
  }

  async delete(id: string): Promise<void> {
    if (id === this.current?.id) {
      await this.autosave.flush();
      this.current = null;
      this.autosave.reset();
      this.world.load([]);
      this.player.set();
      this.onReplaced();
    }
    await this.repo.delete(id);
  }

  /** Records where the player stands, e.g. on pause or when the tab is hidden. */
  savePlayer(): void {
    if (!this.current) return;
    if (JSON.stringify(this.current.player) !== JSON.stringify(this.player.get())) this.autosave.mark();
    void this.autosave.flush();
  }

  private async leave(): Promise<void> {
    this.savePlayer();
    // Never drop unsaved work by switching away from it.
    if (!(await this.autosave.flush())) throw new Error('unsaved');
    this.current = null;
    this.autosave.reset();
  }

  private async write(chunks: Set<string>): Promise<void> {
    if (!this.current) return;
    const writes: ChunkWrites = new Map([...chunks].map((key) => [key, [...this.world.blocksIn(key)]]));
    this.current = { ...this.current, updatedAt: Date.now(), player: this.player.get() };
    await this.repo.save(this.current, writes);
  }
}
