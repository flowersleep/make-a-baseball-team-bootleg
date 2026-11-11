import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseSaveValue, serializeSave } from '../src/save/format';
import { profileOf } from '../src/rules/profile';
import { setEra, leagueId, withEra } from '../src/league/era';
import { syncLegacyCampus } from '../src/content/campus/sync';
import type { LeagueState } from '../src/league/state';
import { SIM_VERSION } from '../src/core/version';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb,mlb'); setEra(null); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
for (const league of ['npb', 'mlb'] as const) it(`carries actual ${league} v3 history into the current profile without rewriting a completed fact`, () => {
  const raw = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/save-${league}-${league}-2026-v3.json.gz`, import.meta.url))).toString());
  const before = digest(raw), stateBefore = digest(raw.snapshot.state);
  const loaded = parseSaveValue(raw), state = loaded.snapshot!.state as LeagueState;
  expect(loaded.migratedProfileFrom).toEqual({ league, from: `${league}-2026-v3`, to: profileOf(league).version });
  expect(state.leagueVersion).toBe(profileOf(league).version);
  expect(state.sim).toBe(SIM_VERSION);
  expect(loaded.sim).toBe(SIM_VERSION);
  expect(state).not.toBe(raw.snapshot.state);
  const campus = state.user?.campus;
  if (state.user && !raw.snapshot.state.user?.campus) {
    expect(campus).toEqual(withEra(state, () => syncLegacyCampus(state.user!, state.year)));
    delete state.user.campus;
  }
  state.leagueVersion = `${league}-2026-v3`;
  state.sim = raw.snapshot.state.sim;
  expect(digest(state)).toBe(stateBefore);
  expect(digest(raw)).toBe(before);
  state.leagueVersion = profileOf(league).version;
  state.sim = SIM_VERSION;
  if (state.user && campus) state.user.campus = campus;
  expect(JSON.parse(serializeSave(loaded)).migratedProfileFrom).toBeUndefined();
  expect(leagueId()).toBe('kbo');
  raw.inputs = [{ at: raw.snapshot.at, kind: 'advance', data: {} }];
  expect(() => parseSaveValue(raw)).toThrow();
}, 90_000);
