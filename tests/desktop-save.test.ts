import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BaseballDesktopBridge } from '../src/desktop/bridge';
import { pendingWork } from '../src/desktop/lifecycle';
import { autoSaver } from '../src/save/autosave';
import { makeSave, serializeSave } from '../src/save/format';
import { nativeStore } from '../src/save/native';
import { openStore } from '../src/save/store';

function fakeDisk() {
  const files = new Map<string, string>();
  const save: BaseballDesktopBridge['save'] = {
    read: async (slot) => files.get(slot) ?? null,
    write: async (slot, text) => { files.set(slot, text); },
    remove: async (slot) => { files.delete(slot); },
    copy: async (from, to) => { const value = files.get(from); if (value !== undefined) files.set(to, value); },
    list: async () => [...files.keys()].map((slot) => ({ slot, seed: 'test', savedAt: '2026-10-25T00:00:00.000Z' })),
  };
  return { files, save };
}

afterEach(() => vi.unstubAllGlobals());

describe('portable desktop save adapter', () => {
  it('round trips the exact source SaveFile and preserves damaged bytes for recovery', async () => {
    const disk = fakeDisk();
    const store = nativeStore(disk.save);
    const value = makeSave('native-test');
    expect(store.kind).toBe('native');
    await store.put('auto', value);
    expect(disk.files.get('auto')).toBe(serializeSave(value));
    expect(await store.get('auto')).toEqual(value);
    disk.files.set('broken', '{broken');
    await store.copy('broken', 'auto-damaged');
    expect(disk.files.get('auto-damaged')).toBe('{broken');
    await expect(store.get('broken')).rejects.toThrow();
    expect((await store.list()).map((row) => row.slot)).toContain('auto-damaged');
    await store.remove('auto-damaged');
    expect(await store.get('auto-damaged')).toBeNull();
  });

  it('selects native storage and propagates filesystem errors without fallback', async () => {
    const disk = fakeDisk();
    disk.save.read = async () => { throw new Error('disk unavailable'); };
    disk.save.write = async () => { throw new Error('disk full'); };
    vi.stubGlobal('window', { baseballDesktop: { save: disk.save } });
    const store = await openStore();
    expect(store.kind).toBe('native');
    await expect(store.get('auto')).rejects.toThrow('disk unavailable');
    await expect(store.put('auto', makeSave('native-test'))).rejects.toThrow('disk full');
  });
});

describe('native close durability', () => {
  it('rejects flush on disk failure and can retry the latest state successfully', async () => {
    let fail = true;
    const written: number[] = [];
    const saver = autoSaver<number>(async (value) => {
      if (fail) throw new Error('disk full');
      written.push(value);
    }, 300, undefined, { propagateErrors: true });
    saver.schedule(1);
    await expect(saver.flush()).rejects.toThrow('disk full');
    fail = false;
    saver.schedule(2);
    await saver.flush();
    expect(written).toEqual([2]);
  });

  it('waits for a worker-like task and follow-up state changes before final save', async () => {
    const tasks = pendingWork();
    let finish!: () => void;
    let state = 0;
    const worker = new Promise<void>((resolve) => { finish = resolve; });
    void tasks.run(async () => {
      await worker;
      state = 1;
      void tasks.run(async () => { state = 2; });
    });
    let saved = -1;
    const closing = tasks.drain().then(() => { saved = state; });
    await Promise.resolve();
    expect(saved).toBe(-1);
    finish();
    await closing;
    expect(saved).toBe(2);
  });
});
