import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { nativeStore } from '../src/save/native';
import { listNamedSaves, loadNamedSave } from '../src/save/slots';
import { SIM_VERSION } from '../src/core/version';
import { setEra } from '../src/league/era';
import type { BaseballDesktopBridge } from '../src/desktop/bridge';

const { createSaveFiles } = createRequire(import.meta.url)('../desktop/save-files.cjs');
const fixture = (file: string) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${file}`, import.meta.url))).toString('utf8'));
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb,mlb'); setEra(null); });
afterEach(() => { vi.unstubAllEnvs(); setEra(null); });
async function disk() {
  const root = join(process.cwd(), '../native-integrity-tests');
  await mkdir(root, { recursive: true });
  const files: BaseballDesktopBridge['save'] = createSaveFiles(await mkdtemp(join(root, 'upstream-catalog-')));
  return { files, store: nativeStore(files) };
}

it.each(['save-2.0.77.json.gz', 'save-npb-npb-2026-v1.json.gz', 'save-mlb-mlb-2026-v3.json.gz'])(
  'lists old %s metadata without expanding its payload, then validates and migrates the chosen file', async file => {
    const { files, store } = await disk(), raw = fixture(file), original = JSON.stringify(raw);
    await files.write('manual-old', original);
    const read = vi.spyOn(files, 'read'), readParts = vi.spyOn(files, 'readParts');
    expect((await listNamedSaves(store))[0]).toMatchObject({ slot: 'manual-old', problem: null, year: raw.snapshot.at.year });
    expect(read).not.toHaveBeenCalled(); expect(readParts).not.toHaveBeenCalled();
    const loaded = await loadNamedSave(store, 'manual-old');
    expect(loaded.sim).toBe(SIM_VERSION); expect(loaded.migratedFrom).toBe('2.0.77');
    expect(readParts).toHaveBeenCalledTimes(1);
    expect(await files.read('manual-old')).toBe(original);
  }, 120_000);

it('does not mistake a known display route for permission to load damaged old data', async () => {
  const { files, store } = await disk(), raw = fixture('save-npb-npb-2026-v1.json.gz');
  delete raw.snapshot.state.rosters;
  await files.write('manual-damaged', JSON.stringify(raw));
  const read = vi.spyOn(files, 'readParts');
  expect((await listNamedSaves(store))[0]!.problem).toBeNull(); expect(read).not.toHaveBeenCalled();
  await expect(loadNamedSave(store, 'manual-damaged')).rejects.toMatchObject({ problem: 'damaged' });
  expect(read).toHaveBeenCalledTimes(1);
});

it.each(['unknown-version', 'disabled-league'])('keeps %s slots visibly unavailable', async kind => {
  const { files, store } = await disk(), raw = fixture('save-npb-npb-2026-v1.json.gz');
  if (kind === 'unknown-version') raw.snapshot.state.leagueVersion = 'npb-unknown';
  else vi.stubEnv('VITE_LEAGUES', '');
  await files.write('manual-unsupported', JSON.stringify(raw));
  expect((await listNamedSaves(store))[0]!.problem).toBeTruthy();
  await expect(loadNamedSave(store, 'manual-unsupported')).rejects.toThrow();
});
