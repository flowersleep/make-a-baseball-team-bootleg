import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseSaveValue, serializeSave, parseSave } from '../src/save/format';
import { withEra, setEra, leagueId } from '../src/league/era';
import { layoutOf } from '../src/league/layout';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { NPB_LAYOUTS } from '../src/rules/profiles/npb-parks';
import type { LeagueState } from '../src/league/state';
import { SIM_VERSION } from '../src/core/version';

const rawSave = () => JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/save-npb-npb-2026-v2.json.gz', import.meta.url))).toString('utf8'));
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra(null); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

it('migrates the actual v2 browser checkpoint without altering recorded games, contracts, ledgers or pending state', () => {
  const raw = rawSave(), before = structuredClone(raw);
  expect(raw.snapshot.state.leagueVersion).toBe('npb-2026-v2');
  expect(NPB_PROFILE.version).toBe('npb-2026-v5');
  expect(raw.snapshot.state.teams).toHaveLength(14);
  expect(raw.snapshot.state.scores).toHaveLength(0);
  expect(raw.snapshot.state.exhibition.scores).toHaveLength(7);
  expect(raw.snapshot.state.exhibition.scores.filter((game: { home: string; away: string }) =>
    game.home === raw.snapshot.state.user.teamId || game.away === raw.snapshot.state.user.teamId)).toHaveLength(1);
  const migrated = parseSaveValue(raw);
  const expected = structuredClone(before);
  expected.sim = expected.snapshot.state.sim = SIM_VERSION;
  expected.migratedFrom = before.sim;
  expected.snapshot.state.leagueVersion = NPB_PROFILE.version;
  expected.migratedProfileFrom = { league: 'npb', from: 'npb-2026-v2', to: NPB_PROFILE.version };
  expect(migrated).toEqual(expected);
  expect(raw).toEqual(before);
  expect(leagueId()).toBe('kbo');
  expect(parseSave(serializeSave(migrated)).snapshot?.state).toEqual(migrated.snapshot?.state);
});

it('uses v3 defaults only for parks without a saved edit and preserves the exact edited geometry', () => {
  const raw = rawSave();
  const edited = { dist: [101, 117, 123, 118, 99], wall: [2, 3, 4, 5, 6] };
  const state = raw.snapshot.state as LeagueState;
  const home = state.teams.find(team => team.id === 'npb-c01')!;
  const other = state.teams.find(team => team.id === 'npb-c03')!;
  home.stadium.layout = structuredClone(edited);
  delete other.stadium.layout;
  const source = JSON.stringify(raw);
  const upgraded = parseSaveValue(raw).snapshot!.state as LeagueState;
  const actual = withEra(upgraded, () => ({
    edited: layoutOf(upgraded.teams.find(team => team.id === home.id)!),
    default: layoutOf(upgraded.teams.find(team => team.id === other.id)!),
  }));
  expect(actual.edited).toEqual(edited);
  expect(actual.default).toEqual(NPB_LAYOUTS[other.id]);
  expect(JSON.stringify(raw)).toBe(source);
});
