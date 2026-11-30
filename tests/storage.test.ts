import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { AutoSave } from '../src/storage/autosave';
import { ImportError, parseWorld, serialize } from '../src/storage/format';
import { WorldRepository, type PlayerState } from '../src/storage/repository';
import { WorldSession } from '../src/storage/session';
import { World, type PlacedBlock } from '../src/world/world';

const block: PlacedBlock = { id: 'stair_wood', x: -3, y: 2, z: 40, rotation: 3 };
let n = 0;

async function setup(name = `db${n++}`) {
  const world = new World(128, 64);
  let state: PlayerState = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const session = new WorldSession(await WorldRepository.open(name), world,
    { get: () => state, set: (s) => { if (s) state = s; } }, () => {});
  return { world, session, name, move: (x: number) => (state = { ...state, x }), where: () => state };
}

describe('file format', () => {
  it('round-trips', () => {
    expect(parseWorld(serialize('بيتي', [block]))).toEqual({ name: 'بيتي', blocks: [block], images: {} });
  });

  const file = (patch: object) => JSON.stringify({ app: 'joudcraft', formatVersion: 2, name: 'a', blocks: [], images: {}, ...patch });
  it.each([
    ['{oops', 'notJson'],
    ['null', 'notWorld'],
    [file({ app: 'other' }), 'notWorld'],
    [file({ formatVersion: 99 }), 'newerVersion'],
    [file({ formatVersion: 0 }), 'notWorld'],
    [file({ blocks: [['nope', 0, 0, 0, 0]] }), 'badBlock'],
    [file({ blocks: [['cube_wood', 64, 0, 0, 0]] }), 'badBlock'],
    [file({ blocks: [['cube_wood', 0.5, 0, 0, 0]] }), 'badBlock'],
    [file({ blocks: [['cube_wood', 0, 0, 0, 4]] }), 'badBlock'],
    [file({ blocks: [['cube_wood', 0, 0, 0, 0], ['cube_stone', 0, 0, 0, 0]] }), 'badBlock'],
  ])('rejects %s', (text, reason) => {
    expect(() => parseWorld(text)).toThrow(new ImportError(reason as never));
  });
});

describe('saving', () => {
  it('restores blocks and player after reopening, including removals', async () => {
    const a = await setup();
    await a.session.create('one');
    a.world.set(block, block);
    a.world.set({ x: 1, y: 0, z: 1 }, block);
    await a.session.autosave.flush();
    a.world.remove({ x: 1, y: 0, z: 1 });
    a.move(7);
    a.session.savePlayer();
    await a.session.autosave.flush();

    const b = await setup(a.name);
    await b.session.openLast();
    expect(b.world.all()).toEqual([block]);
    expect(b.where().x).toBe(7);
  });

  it('keeps worlds apart through switching, renaming, importing and deleting', async () => {
    const { world, session } = await setup();
    await session.create('one');
    const first = session.current!.id;
    world.set(block, block);
    await session.create('two');
    expect(world.all()).toEqual([]);
    const exported = await session.export(first);
    await session.import(exported.json);
    expect(world.all()).toEqual([block]);
    expect((await session.list()).length).toBe(3);

    await session.rename(first, 'renamed');
    await session.delete(session.current!.id);
    expect(session.current).toBeNull();
    expect(world.all()).toEqual([]);
    expect((await session.list()).map((w) => w.name).sort()).toEqual(['renamed', 'two']);
    await session.open(first);
    expect(world.all()).toEqual([block]);
  });

  it('keeps failed changes and writes them on retry', async () => {
    let fail = true;
    const written: string[][] = [];
    const save = new AutoSave(async (chunks) => {
      if (fail) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      written.push([...chunks]);
    });
    const quiet = console.error;
    console.error = () => {};
    save.mark('0,0,0');
    expect(await save.flush()).toBe(false);
    console.error = quiet;
    expect(save.state).toBe('full');
    fail = false;
    expect(await save.flush()).toBe(true);
    expect(written).toEqual([['0,0,0']]);
  });
});
