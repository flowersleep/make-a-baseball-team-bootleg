import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { setEra, leagueId, withEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import { availableLeagues, profileOf, leagueProfile, currency, rules, registerProfileForTest } from '../src/rules/profile';
import { gameRules } from '../src/rules/game';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { NPB_BLOCKED_NAMES, npbNameLabel } from '../src/rules/profiles/npb-names';
import { stateProblem } from '../src/save/check';
import { parseSave, parseSaveValue, serializeSave } from '../src/save/format';
import { memoryStore } from '../src/save/store';
import { buildNpbProfileFixture, NPB_FIXTURE_DATE, NPB_FIXTURE_SEED } from './fixtures/npb-profile-fixture';
import { SIM_VERSION } from '../src/core/version';

const fixtureText = () => gunzipSync(readFileSync(new URL('./fixtures/save-npb-npb-2026-v1.json.gz', import.meta.url))).toString('utf8');
afterEach(() => { vi.unstubAllEnvs(); setEra(null); });

it('keeps NPB unavailable by default, enables only named development profiles, and restores test registration', () => {
  vi.stubEnv('VITE_LEAGUES', '');
  expect(availableLeagues()).toEqual(['kbo']);
  expect(profileOf()).toBe(KBO_PROFILE);
  expect(() => profileOf('npb')).toThrow(/npb/);
  expect(() => parseSave(fixtureText())).toThrow(expect.objectContaining({ problem: 'leagueUnavailable' }));
  vi.stubEnv('VITE_LEAGUES', 'unknown, npb,mlb,npb');
  expect(availableLeagues()).toEqual(['kbo', 'npb', 'mlb']);
  expect(profileOf('npb')).toBe(NPB_PROFILE);
  expect(profileOf('mlb').id).toBe('mlb');
  const replacement = { ...NPB_PROFILE, version: 'test-only' };
  const restore = registerProfileForTest(replacement);
  try { expect(profileOf('npb')).toBe(replacement); } finally { restore(); }
  expect(profileOf('npb')).toBe(NPB_PROFILE);
  vi.stubEnv('VITE_LEAGUES', '');
  expect(availableLeagues()).toEqual(['kbo']);
});

it('dispatches the actual independent NPB profile and restores the KBO context', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb');
  withEra({ league: 'npb' }, () => {
    expect(leagueProfile()).toBe(NPB_PROFILE);
    expect(rules().league).toMatchObject({ clubs: 12, gamesPerClub: 143, rosterLimit: 70 });
    expect(currency()).toMatchObject({ code: 'JPY', storageUnit: 10_000 });
    expect(leagueProfile().farm.militaryTeam).toBeNull();
    const home = 'npb-c01', away = 'npb-p01';
    expect(gameRules({ year: 2026, homeId: home, awayId: away, phase: 'regular' })).toMatchObject({ designatedHitter: false, maxInnings: 12 });
    expect(gameRules({ year: 2027, homeId: home, awayId: away, phase: 'regular' }).designatedHitter).toBe(true);
    const plan = leagueProfile().schedules.plan({ teamIds: NPB_CLUBS.map((c) => c.id), year: 2026, seed: NPB_FIXTURE_SEED });
    expect(plan.games).toBe(143);
    expect(plan.leagues.map((l) => [l.id, l.divisions.flat().length])).toEqual([['central', 6], ['pacific', 6]]);
  });
  expect(leagueId()).toBe('kbo');
  expect(leagueProfile()).toBe(KBO_PROFILE);
});

it('recreates the versioned native NPB fixture deterministically and round-trips without repairs or currency loss', async () => {
  vi.stubEnv('VITE_LEAGUES', 'npb');
  const text = fixtureText();
  expect(createHash('sha256').update(text).digest('hex')).toBe('31108c6a96dab9c160faebc2342ff04cd3c6f8f36e6c16f7c033367096d0224d');
  const rebuilt = buildNpbProfileFixture();
  rebuilt.sim = rebuilt.release = '2.0.77';
  (rebuilt.snapshot!.state as LeagueState).sim = '2.0.77';
  (rebuilt.snapshot!.state as LeagueState).leagueVersion = 'npb-2026-v1';
  expect(serializeSave(rebuilt)).toBe(text);
  const saved = parseSave(text);
  const state = saved.snapshot!.state as LeagueState;
  expect(saved).toMatchObject({ sim: SIM_VERSION, migratedFrom: '2.0.77', seed: NPB_FIXTURE_SEED, savedAt: NPB_FIXTURE_DATE, inputs: [] });
  expect(state).toMatchObject({ league: 'npb', leagueVersion: NPB_PROFILE.version, phase: 'offseason', year: 2026, history: [], scores: [], schedule: [], user: null });
  expect(stateProblem(state)).toBeNull();
  expect(state.teams.map((team) => team.id)).toEqual(NPB_CLUBS.map((team) => team.id));
  const players = Object.values(state.players);
  expect(players).toHaveLength(36);
  expect(new Set(players.map((p) => p.name)).size).toBe(players.length);
  for (const player of players) {
    expect(NPB_BLOCKED_NAMES.has(player.name)).toBe(false);
    expect(npbNameLabel(player.name, 'en')).not.toBe(player.name);
    expect(npbNameLabel(player.name, 'ja')).not.toBe(player.name);
    expect(player.education.history.every((row) => row.institutionId.startsWith('npb-fictional-'))).toBe(true);
    expect(player.service).toMatchObject({ military: 'exempt', creditedSeasons: 0, carriedDays: 0 });
    expect(player.contract?.salaries).toEqual([{ season: 2027, amount: player.contract?.kind === 'development' ? 240 : 420 }]);
    expect(player.career).toEqual([]);
  }
  for (const roster of Object.values(state.rosters)) {
    expect(roster.active).toHaveLength(1); expect(roster.futures).toHaveLength(1); expect(roster.third).toHaveLength(1);
  }
  const expected = JSON.parse(text);
  expected.sim = expected.snapshot.state.sim = SIM_VERSION;
  expected.migratedFrom = '2.0.77';
  expected.snapshot.state.leagueVersion = NPB_PROFILE.version;
  expected.migratedProfileFrom = { league: 'npb', from: 'npb-2026-v1', to: NPB_PROFILE.version };
  expect(saved).toEqual(expected);
  const store = memoryStore();
  await store.put('npb-v1', saved);
  expect(serializeSave((await store.get('npb-v1'))!)).toBe(serializeSave(saved));
  expect(leagueId()).toBe('kbo');
});

it('refuses a changed NPB rules version without mutating the saved fixture', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb');
  const saved = JSON.parse(fixtureText());
  const hash = () => createHash('sha256').update(JSON.stringify(saved)).digest('hex');
  const before = hash();
  const restore = registerProfileForTest({ ...NPB_PROFILE, version: 'unknown-future-version' });
  try { expect(() => parseSaveValue(saved)).toThrow(expect.objectContaining({ problem: 'leagueVersion' })); }
  finally { restore(); }
  expect(hash()).toBe(before);
  expect(parseSaveValue(saved).snapshot?.state).toMatchObject({ leagueVersion: NPB_PROFILE.version });
});
