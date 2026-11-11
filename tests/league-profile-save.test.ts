import { quarantineFailedAutosave } from '../src/save/recovery';
import { AUTO_SLOT, DAMAGED_SLOT } from '../src/save/store';
import { afterEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { setEra, leagueId } from '../src/league/era';
import { bootstrap, createLeague } from '../src/league/history';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { registerProfileForTest } from '../src/rules/profile';
import { makeSave, parseSave, parseSaveValue, serializeSave, SaveError } from '../src/save/format';
import { repairState } from '../src/save/migrate';
import { nativeStore } from '../src/save/native';
import { memoryStore } from '../src/save/store';
import { listNamedSaves, loadNamedSave } from '../src/save/slots';
import { loadSave } from './helpers';
import type { BaseballDesktopBridge } from '../src/desktop/bridge';

const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../desktop/save-files.cjs');
const now = new Date('2026-11-06T00:00:00Z');
afterEach(() => setEra(null));

it('keeps legacy KBO save bytes and omits profile identity on creation and round-trip', () => {
  const state = loadSave('2.0.76');
  const snapshot = { at: { year: state.year, phase: 'regularSeason' as const }, state };
  const save = makeSave(state.seed, [], snapshot, now);
  const before = serializeSave(save);
  expect(Object.hasOwn(state, 'league')).toBe(false);
  expect(Object.hasOwn(state, 'leagueVersion')).toBe(false);
  expect(serializeSave(parseSave(before))).toBe(before);
  expect(serializeSave(makeSave('empty', [], null, now))).toBe('{"format":"kbo-expansion-save","version":1,"sim":"2.0.84-club.1","release":"2.0.84-club.1","seed":"empty","savedAt":"2026-11-06T00:00:00.000Z","snapshot":null,"inputs":[]}');
});

it('stamps non-KBO identity during bootstrap and passes createLeague options before any played history', () => {
  const profile = { ...KBO_PROFILE, id: 'npb' as const, version: 'fixture-v1' };
  const restore = registerProfileForTest(profile);
  try {
    setEra({ league: 'npb' });
    const state = bootstrap('profile-stamp');
    expect(state).toMatchObject({ league: 'npb', leagueVersion: 'fixture-v1' });
    const stop = new Error('stop after bootstrap');
    expect(() => createLeague('profile-create', () => { expect(leagueId()).toBe('npb'); throw stop; }, 0, false, undefined, { league: 'npb' })).toThrow(stop);
  } finally { restore(); }
  const progress = vi.fn();
  expect(() => createLeague('missing-profile', progress, 0, false, undefined, { league: 'mlb' })).toThrow(/mlb/);
  expect(progress).not.toHaveBeenCalled();
}, 120000);

it('rejects unavailable or different profile versions before repairs can mutate data', () => {
  for (const league of ['npb', 'unrecognized']) {
    const state = { league, leagueVersion: 'other', players: { p: { teamId: 't', status: 'freeAgent', contract: { teamId: 't' } } } };
    const save = makeSave('profile', [], { at: { year: 2026, phase: 'regularSeason' }, state }, now);
    const before = JSON.stringify(state);
    try { parseSaveValue(save); throw new Error('expected refusal'); }
    catch (error) { expect(error).toBeInstanceOf(SaveError); expect((error as SaveError).problem).toBe('leagueUnavailable'); }
    expect(() => repairState(state)).toThrow();
    expect(JSON.stringify(state)).toBe(before);
  }
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'npb', version: 'fixture-v2' });
  try {
    for (const version of [undefined, 'fixture-v1']) {
      const save = makeSave('profile', [], { at: { year: 2026, phase: 'regularSeason' }, state: { league: 'npb', leagueVersion: version } }, now);
      try { parseSaveValue(save); throw new Error('expected refusal'); }
      catch (error) { expect(error).toBeInstanceOf(SaveError); expect((error as SaveError).problem).toBe('leagueVersion'); }
    }
  } finally { restore(); }
});

it('preserves profile identity through browser and native slots and validates it again on load', async () => {
  const state = loadSave('2.0.76');
  state.league = 'npb'; state.leagueVersion = 'fixture-v1';
  const save = makeSave(state.seed, [], { at: { year: state.year, phase: 'regularSeason' }, state }, now);
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'npb', version: 'fixture-v1' });
  const root = join(process.cwd(), '../native-integrity-tests');
  await mkdir(root, { recursive: true });
  const folder = await mkdtemp(join(root, 'profile-'));
  const files: BaseballDesktopBridge['save'] = createSaveFiles(folder);
  const native = nativeStore(files);
  try {
    for (const store of [memoryStore(), native]) {
      await store.put('manual-profile', save);
      expect((await listNamedSaves(store))[0]).toMatchObject({ league: 'npb', problem: null });
      const loaded = await loadNamedSave(store, 'manual-profile');
      expect(loaded.snapshot?.state).toMatchObject({ league: 'npb', leagueVersion: 'fixture-v1' });
    }
    expect((await files.list())[0]?.catalog).toMatchObject({ league: 'npb', leagueVersion: 'fixture-v1' });
    await native.put(AUTO_SLOT, save);
  } finally { restore(); }
  const rows = await listNamedSaves(native);
  expect(rows[0]?.problem).toBeTruthy();
  await expect(loadNamedSave(native, 'manual-profile')).rejects.toMatchObject({ problem: 'leagueUnavailable' });
  expect(await files.read('manual-profile')).not.toBeNull();
  const before = await files.read(AUTO_SLOT);
  for (const store of [native, memoryStore()]) {
    if (store.kind !== 'native') await store.put(AUTO_SLOT, save);
    try { await store.get(AUTO_SLOT); throw new Error('expected unsupported profile'); }
    catch (error) {
      expect(error).toMatchObject({ problem: 'leagueUnavailable' });
      await quarantineFailedAutosave(store, error);
    }
    expect((await store.list()).some((entry) => entry.slot === AUTO_SLOT)).toBe(true);
    expect((await store.list()).some((entry) => entry.slot === DAMAGED_SLOT)).toBe(false);
    await quarantineFailedAutosave(store, new SaveError('leagueVersion', 'fixture version mismatch'));
    expect((await store.list()).some((entry) => entry.slot === AUTO_SLOT)).toBe(true);
  }
  expect(await files.read(AUTO_SLOT)).toBe(before);
});
