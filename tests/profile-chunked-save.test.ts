import { afterEach, beforeEach, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { makeSave, serializeSave } from '../src/save/format';
import { encodeSaveParts, needsSaveParts } from '../src/save/parts';
import { memoryStore, indexedDbStore } from '../src/save/store';
import { nativeStore } from '../src/save/native';
import { exportSaveFile, importSaveFile } from '../src/save/portable';
const { createSaveFiles } = createRequire(import.meta.url)('../desktop/save-files.cjs');
let restore: () => void;
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { setEra(null); restore(); });
const fixture = () => {
  const state = createHistoryState('parts-roundtrip');
  const at = { year: state.year, phase: 'offseason' as const };
  const save = makeSave(state.seed, [{ at, kind: 'codec-test', data: 'x'.repeat(800_000) }], { at, state });
  save.migratedProfileFrom = { league: 'mlb', from: 'mlb-2026-v3', to: MLB_PROFILE.version };
  return save;
};

it('round-trips chunked browser slots and raw backups without persisting migration notices', async () => {
  const save = fixture(), expected = JSON.parse(serializeSave(save));
  expect(encodeSaveParts(save).parts.length).toBeGreaterThan(1);
  for (const store of [memoryStore(), await indexedDbStore('profile-parts', new IDBFactory())]) {
    await store.put('auto', save);
    expect(await store.get('auto')).toEqual(expected);
    await store.copy('auto', 'backup'); await store.remove('auto');
    expect(await store.get('backup')).toEqual(expected);
    expect((await store.list()).map(row => row.slot)).toEqual(['backup']);
  }
  expect(needsSaveParts(makeSave('legacy-kbo'))).toBe(false);
});

it('uses the existing native envelope in both directions and rejects corrupt backups', async () => {
  const save = fixture(), expected = JSON.parse(serializeSave(save));
  const directory = await mkdtemp(join(tmpdir(), 'profile-save-parts-'));
  const disk = createSaveFiles(directory), store = nativeStore(disk);
  await store.put('native', save);
  expect(await store.get('native')).toEqual(expected);
  const nativeBytes = await readFile(join(directory, 'native.mbtsave'));
  expect(nativeBytes.subarray(0, 11).toString()).toBe('MBT-SAVE/3\n');
  expect(await importSaveFile(new Blob([nativeBytes as BlobPart]))).toEqual(expected);
  const backup = await exportSaveFile(save);
  expect(backup.suffix).toBe('.mbtsave');
  const bytes = new Uint8Array(await backup.blob.arrayBuffer());
  await writeFile(join(directory, 'browser.mbtsave'), bytes);
  expect(await store.get('browser')).toEqual(expected);
  bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
  await expect(importSaveFile(new Blob([bytes as BlobPart]))).rejects.toMatchObject({ problem: 'damaged' });
  const old = makeSave('old-json');
  expect(await importSaveFile((await exportSaveFile(old)).blob)).toEqual(old);
});

it('reports a malformed IndexedDB chunk record as damaged without deleting its slot', async () => {
  const factory = new IDBFactory(), store = await indexedDbStore('damaged-parts', factory);
  const opening = factory.open('damaged-parts');
  const db = await new Promise<IDBDatabase>((resolve, reject) => { opening.onsuccess = () => resolve(opening.result); opening.onerror = () => reject(opening.error); });
  const transaction = db.transaction('saves', 'readwrite');
  transaction.objectStore('saves').put({ slot: 'old', seed: 'original', savedAt: '2026-11-08', parts: { version: 1, records: null } });
  await new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
  await expect(store.get('old')).rejects.toMatchObject({ problem: 'damaged' });
  expect((await store.list())[0]?.slot).toBe('old');
  db.close();
});
