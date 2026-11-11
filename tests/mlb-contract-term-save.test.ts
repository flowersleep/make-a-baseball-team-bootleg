import { afterEach, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { registerProfileForTest } from '../src/rules/profile';
import { makeSave, parseSave, parseSaveValue, serializeSave } from '../src/save/format';
import { migrateLeagueSnapshot } from '../src/save/profile-migrate';
import { buildMlbPerfFixture } from './fixtures/mlb-perf-fixture';
import manifest from './fixtures/mlb-v1-draft-boundaries/manifest.json';

let restore: () => void;
const now = new Date('2026-11-07T00:00:00Z');
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
beforeEach(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterEach(() => { restore(); setEra(null); });

it.each(manifest.snapshots)('preserves the original v1 $name save and refuses to invent contract terms', (row) => {
  const bytes = readFileSync(new URL(`./fixtures/mlb-v1-draft-boundaries/${row.file}`, import.meta.url));
  expect(sha(bytes)).toBe(row.gzipSha256);
  const text = gunzipSync(bytes).toString('utf8');
  expect(sha(text)).toBe(row.serializedSha256);
  const value = JSON.parse(text);
  const before = JSON.stringify(value);
  expect(() => parseSaveValue(value)).toThrow(expect.objectContaining({ problem: 'leagueVersion' }));
  expect(JSON.stringify(value)).toBe(before);
  expect(migrateLeagueSnapshot(value.snapshot.state)).toBeNull();
});

it('migrates only a genuinely untouched empty v1 bootstrap and keeps queued inputs out', () => {
  const state = createHistoryState('empty-contract-migration');
  state.leagueVersion = 'mlb-2026-v1';
  const save = makeSave(state.seed, [], { at: { year: state.year, phase: 'offseason' }, state }, now);
  const before = serializeSave(save);
  const loaded = parseSaveValue(save);
  expect(loaded.migratedProfileFrom).toEqual({ league: 'mlb', from: 'mlb-2026-v1', to: MLB_PROFILE.version });
  expect(loaded.snapshot!.state).toEqual({ ...state, leagueVersion: MLB_PROFILE.version });
  expect(serializeSave(save)).toBe(before);
  expect(serializeSave(loaded)).not.toContain('migratedProfileFrom');
  save.inputs.push({ at: save.snapshot!.at, kind: 'advance', data: null });
  expect(() => parseSaveValue(save)).toThrow(expect.objectContaining({ problem: 'leagueVersion' }));
  expect(migrateLeagueSnapshot({ ...state, profileFinanceEstimates: { basis: 'F-est', clubs: {}, seasons: [] } })).toBeNull();
});

it('rejects the old populated cohort without F-est history and preserves term-corruption input bytes', () => {
  const state = buildMlbPerfFixture(30);
  const save = makeSave(state.seed, [], { at: { year: state.year, phase: 'offseason' }, state }, now);
  const text = serializeSave(save);
  expect(() => parseSave(text)).toThrow(expect.objectContaining({ problem: 'damaged' }));
  expect(serializeSave(save)).toBe(text);
  const player = Object.values(state.players).find(p => p.contract?.major?.kind === 'major')!;
  expect(player.contract!.major!.term).toBeDefined();
  for (const damage of ['missing', 'conflicting', 'duplicate-current'] as const) {
    const value = JSON.parse(text);
    const contract = value.snapshot.state.players[player.id].contract;
    if (damage === 'missing') delete contract.major.term;
    else {
      const current = contract.major.term.salaries[0];
      if (damage === 'conflicting') current.amount += 1;
      else contract.salaries.unshift({ season: current.season, amount: current.amount + 1 });
    }
    const before = JSON.stringify(value);
    expect(() => parseSaveValue(value)).toThrow(expect.objectContaining({ problem: 'damaged' }));
    expect(JSON.stringify(value)).toBe(before);
  }
});
