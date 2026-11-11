import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra, leagueId, withEra } from '../src/league/era';
import { parseSave, parseSaveValue, serializeSave, type SaveFile } from '../src/save/format';
import { nativeStore } from '../src/save/native';
import { memoryStore } from '../src/save/store';
import { loadNamedSave, listNamedSaves } from '../src/save/slots';
import { SIM_VERSION } from '../src/core/version';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { profileMigrationNotice } from '../src/ui/profile-migration';
import { setLocale } from '../src/i18n';
import type { BaseballDesktopBridge } from '../src/desktop/bridge';
import { PROFILE_OFFSEASON_STEPS, profileOffseasonSteps } from '../src/league/profile-offseason';
import { freeAgencyDates } from '../src/league/profile-calendar';
import type { LeagueState } from '../src/league/state';
const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../desktop/save-files.cjs');
const text = () => gunzipSync(readFileSync(new URL('./fixtures/save-npb-npb-2026-v1.json.gz', import.meta.url))).toString('utf8');
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra(null); });
afterEach(() => { vi.unstubAllEnvs(); setEra(null); setLocale('ko'); });

it('updates only the named profile version and a retired pending board decision, preserving all recorded history', () => {
  const raw = JSON.parse(text());
  const state = raw.snapshot.state;
  state.board = { on: true, changes: [{ from: 2027, item: 'twoLeagues', value: 0 }], votes: [{ year: 2026, label: 'preserved' }] };
  state.pending = { kind: 'board', motions: [], expected: [], options: [], optionYes: [], need: 8 };
  state.offseason = { year: 2026, step: 0, done: ['board'] };
  const before = structuredClone(raw);
  const result = parseSaveValue(raw);
  const expected = structuredClone(before);
  expected.sim = SIM_VERSION;
  expected.snapshot.state.sim = SIM_VERSION;
  expected.migratedFrom = before.sim;
  expected.snapshot.state.leagueVersion = NPB_PROFILE.version;
  expected.snapshot.state.pending = null;
  expected.snapshot.state.offseason.boardHeld = true;
  expected.migratedProfileFrom = { league: 'npb', from: 'npb-2026-v1', to: NPB_PROFILE.version };
  expect(result).toEqual(expected);
  expect(raw).toEqual(before);
  expect(leagueId()).toBe('kbo');
  const { migratedProfileFrom: _notice, ...persisted } = result;
  expect(parseSave(serializeSave(result))).toEqual(persisted);
  expect(parseSaveValue(structuredClone(result))).toEqual(persisted);
});

it('refuses unknown versions, trailing old-rule actions and damaged data without mutating the source', () => {
  for (const change of ['version', 'inputs', 'damaged'] as const) {
    const raw = JSON.parse(text());
    if (change === 'version') raw.snapshot.state.leagueVersion = 'npb-unknown';
    if (change === 'inputs') raw.inputs = [{ at: raw.snapshot.at, kind: 'advance', data: {} }];
    if (change === 'damaged') delete raw.snapshot.state.rosters;
    const before = JSON.stringify(raw);
    expect(() => parseSaveValue(raw)).toThrow(expect.objectContaining({ problem: change === 'damaged' ? 'damaged' : change === 'inputs' ? 'otherSim' : 'leagueVersion' }));
    expect(JSON.stringify(raw)).toBe(before);
  }
});

it('restores deleted league maps from saved founding assignments and refuses to invent missing assignments', () => {
  const raw = JSON.parse(text()), state = raw.snapshot.state;
  for (const id of ['new', 'rival']) state.teams.push({ ...structuredClone(state.teams[0]), id });
  state.profileAssignments = { leagues: Object.fromEntries(state.teams.map((team: { id: string }) =>
    [team.id, team.id.startsWith('npb-c') || team.id === 'new' ? 'central' : 'pacific'])), farms: {} };
  state.twelve = { teamId: 'rival', format: 'single', leagues: undefined };
  delete state.leagueSides;
  const original = JSON.stringify(raw);
  const restored = parseSaveValue(raw).snapshot!.state as typeof state;
  expect(restored.leagueSides.sides.new).toBe('dream');
  expect(restored.leagueSides.sides.rival).toBe('magic');
  expect(restored.twelve.format).toBe('two');
  expect(restored.twelve.leagues).toEqual(restored.leagueSides.sides);
  expect(JSON.stringify(raw)).toBe(original);
  delete state.profileAssignments;
  const unsupported = JSON.stringify(raw);
  expect(() => parseSaveValue(raw)).toThrow(expect.objectContaining({ problem: 'leagueVersion' }));
  expect(JSON.stringify(raw)).toBe(unsupported);
});

it('lists and loads v1 browser/native slots while raw backups retain the original bytes', async () => {
  const root = join(process.cwd(), '../native-integrity-tests');
  await mkdir(root, { recursive: true });
  const folder = await mkdtemp(join(root, 'npb-migration-'));
  const files: BaseballDesktopBridge['save'] = createSaveFiles(folder);
  const raw = JSON.parse(text()) as SaveFile;
  for (const store of [memoryStore(), nativeStore(files)]) {
    await store.put('manual-v1', raw);
    const row = (await listNamedSaves(store)).find((entry) => entry.slot === 'manual-v1');
    expect(row).toMatchObject({ league: 'npb', problem: null });
    const upgraded = await loadNamedSave(store, 'manual-v1');
    expect(upgraded.migratedProfileFrom).toMatchObject({ from: 'npb-2026-v1', to: NPB_PROFILE.version });
    await store.copy('manual-v1', 'backup-npb-2026-v1');
    await store.put('manual-v2', upgraded);
    const loaded = await loadNamedSave(store, 'manual-v2');
    expect(loaded.snapshot?.state).toEqual(upgraded.snapshot?.state);
    expect(loaded.migratedProfileFrom).toBeUndefined(); // Already migrated slots must not replace a raw v1 backup.
  }
  expect(await files.read('manual-v1')).toBe(serializeSave(raw));
  expect(await files.read('backup-npb-2026-v1')).toBe(serializeSave(raw));
});

it.each(['ko', 'en', 'ja'] as const)('explains the profile-only migration in %s', (locale) => {
  setLocale(locale);
  const value = profileMigrationNotice({ league: 'npb', from: 'npb-2026-v1', to: NPB_PROFILE.version });
  expect(value).toContain('npb-2026-v1');
  expect(value).toContain(NPB_PROFILE.version);
  expect(value).not.toContain('{');
  if (locale !== 'ko') expect(value).not.toMatch(/[가-힣]/);
});


it('maps a saved v1 offseason cursor to the same dated event and rejects already overtaken market rounds', () => {
  const raw = JSON.parse(text()), state = raw.snapshot.state;
  state.profileCalendar = { year: 2026, date: '2026-10-07', seriesEndedOn: '2026-10-07', completed: [],
    freeAgency: withEra(state, () => freeAgencyDates('2026-10-07')) };
  state.offseason = { year: 2026, step: PROFILE_OFFSEASON_STEPS.indexOf('draft') };
  const before = JSON.stringify(raw);
  const migrated = parseSaveValue(raw).snapshot!.state as LeagueState;
  expect(withEra(migrated, () => profileOffseasonSteps(migrated)[migrated.offseason!.step])).toBe('freeAgency');
  expect(migrated.profileCalendar).toEqual(state.profileCalendar);
  expect(JSON.stringify(raw)).toBe(before);
  state.offseason.step = PROFILE_OFFSEASON_STEPS.indexOf('freeAgency');
  state.profileCalendar.date = '2026-10-22';
  state.offseason.fa = { year: 2026, openedOn: '2026-10-19', round: 1 };
  const resumed = parseSaveValue(raw).snapshot!.state as LeagueState;
  expect(withEra(resumed, () => profileOffseasonSteps(resumed)[resumed.offseason!.step])).toBe('faAfterDraft');
  expect(resumed.profileCalendar!.date).toBe('2026-10-22');
  state.offseason.fa.round = 0;
  const unsupported = JSON.stringify(raw);
  expect(() => parseSaveValue(raw)).toThrow(expect.objectContaining({ problem: 'leagueVersion' }));
  expect(JSON.stringify(raw)).toBe(unsupported);
  expect(leagueId()).toBe('kbo');
});
