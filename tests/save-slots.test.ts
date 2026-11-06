import { describe, expect, it } from 'vitest';
import { makeSave, parseSave, serializeSave } from '../src/save/format';
import { memoryStore, type SaveStore } from '../src/save/store';
import { createNamedSave, listNamedSaves, loadNamedSave, overwriteNamedSave } from '../src/save/slots';

describe('named save catalog', () => {
  it('persists labels with data, allows duplicate display names, leaves original game untouched', async () => {
    const store = memoryStore(), save = makeSave('original-seed');
    const first = await createNamedSave(store, save, '  시즌 개막  ');
    const second = await createNamedSave(store, save, '시즌 개막');
    expect(first).not.toBe(second);
    expect(save.slotMeta).toBeUndefined();
    expect((await loadNamedSave(store, first)).slotMeta?.name).toBe('시즌 개막');
    expect(parseSave(serializeSave(await loadNamedSave(store, first))).seed).toBe(save.seed);
    expect((await listNamedSaves(store)).map((row) => row.name)).toEqual(['시즌 개막', '시즌 개막']);
  });
  it('overwrites only an existing manual slot and keeps auto/backup intact', async () => {
    const store = memoryStore(), original = makeSave('old'), newer = makeSave('new');
    await store.put('auto', original);
    const slot = await createNamedSave(store, original, '시작');
    await overwriteNamedSave(store, slot, newer, '새 시즌');
    expect((await store.get(slot))?.seed).toBe('new');
    await expect(overwriteNamedSave(store, 'auto', newer, '오류')).rejects.toThrow();
    await expect(overwriteNamedSave(store, 'manual-missing', newer, '오류')).rejects.toThrow();
    expect((await store.get('auto'))?.seed).toBe('old');
  });
  it('rejects invalid names and path inputs before writing', async () => {
    const store = memoryStore(), save = makeSave('a');
    for (const name of ['', ' ', 'x'.repeat(81), 'a\nb']) await expect(createNamedSave(store, save, name)).rejects.toThrow();
    for (const slot of ['../auto', 'auto-swap', 'auto-damaged']) await expect(loadNamedSave(store, slot)).rejects.toThrow();
    expect(await store.list()).toEqual([]);
  });
  it('keeps a damaged entry visible without blocking healthy manual and automatic saves', async () => {
    const base = memoryStore();
    for (const slot of ['manual-good', 'manual-bad', 'auto', 'auto-1', 'auto-before-restore', 'backup-older', 'auto-swap']) await base.put(slot, makeSave(slot));
    const store: SaveStore = { ...base, get: async (slot) => { if (slot === 'manual-bad') throw new Error('손상된 저장'); return base.get(slot); } };
    const rows = await listNamedSaves(store);
    expect(rows).toHaveLength(6);
    expect(rows.find((row) => row.slot === 'manual-bad')?.problem).toBe('손상된 저장');
    expect(rows.find((row) => row.slot === 'auto')?.kind).toBe('auto');
    expect(rows.find((row) => row.slot === 'auto-before-restore')?.name).toBe('불러오기 전 진행');
    await expect(loadNamedSave(store, 'manual-bad')).rejects.toThrow('손상된 저장');
  });
  it('does not report success or replace data when writes fail', async () => {
    const base = memoryStore();
    const slot = await createNamedSave(base, makeSave('old'), '보관');
    const failed: SaveStore = { ...base, put: async () => { throw new Error('disk full'); } };
    await expect(overwriteNamedSave(failed, slot, makeSave('new'), '새 저장')).rejects.toThrow('disk full');
    await expect(createNamedSave(failed, makeSave('new'), '새 저장')).rejects.toThrow('disk full');
    expect((await base.get(slot))?.seed).toBe('old');
  });
});
