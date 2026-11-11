import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseSaveValue, serializeSave } from '../src/save/format';
import { SIM_VERSION } from '../src/core/version';
import { profileOf } from '../src/rules/profile';
import { setEra, leagueId } from '../src/league/era';
import type { LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb,mlb'); setEra(null); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

for (const league of ['npb', 'mlb'] as const) {
  const fixture = () => {
    const value = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/save-${league}-${league}-2026-v3.json.gz`, import.meta.url))).toString());
    // v3 -> v4 changed future calibration only; the completed facts use the same schema.
    value.snapshot.state.leagueVersion = `${league}-2026-v4`;
    return value;
  };
  it(`preserves recorded ${league} history and contracts when both simulation and profile advance`, () => {
    const raw = fixture(), before = digest(raw);
    expect(raw.sim).toBe('2.0.77');
    expect(raw.snapshot.state.sim).toBe(raw.sim);
    const loaded = parseSaveValue(raw), state = loaded.snapshot!.state as LeagueState;
    expect(loaded.sim).toBe(SIM_VERSION);
    expect(state.sim).toBe(SIM_VERSION);
    expect(state.leagueVersion).toBe(profileOf(league).version);
    expect(loaded.migratedFrom).toBe('2.0.77');
    expect(loaded.migratedProfileFrom).toEqual({ league, from: `${league}-2026-v4`, to: profileOf(league).version });
    const oldStamps = { ...state, sim: raw.snapshot.state.sim, leagueVersion: raw.snapshot.state.leagueVersion };
    expect(digest(oldStamps)).toBe(digest(raw.snapshot.state));
    expect(digest(raw)).toBe(before);
    const saved = serializeSave(loaded), reread = parseSaveValue(JSON.parse(saved));
    expect(reread.snapshot!.state).toEqual(state);
    expect(reread.migratedProfileFrom).toBeUndefined();
    expect(leagueId()).toBe('kbo');
  }, 90_000);
  it.each(['actions', 'unknown-profile', 'unknown-simulation', 'inconsistent-stamps', 'current-profile-old-sim'] as const)(`rejects ${league} %s without changing the original`, (kind) => {
    const raw = fixture();
    if (kind === 'actions') raw.inputs = [{ at: raw.snapshot.at, kind: 'advance', data: {} }];
    if (kind === 'unknown-profile') raw.snapshot.state.leagueVersion = `${league}-unknown`;
    if (kind === 'unknown-simulation') raw.sim = '2.0.999';
    if (kind === 'inconsistent-stamps') raw.snapshot.state.sim = '2.0.76';
    if (kind === 'current-profile-old-sim') raw.snapshot.state.leagueVersion = profileOf(league).version;
    const before = digest(raw);
    expect(() => parseSaveValue(raw)).toThrow();
    expect(digest(raw)).toBe(before);
  });
}
