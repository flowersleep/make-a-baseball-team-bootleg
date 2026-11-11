import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseSaveValue, serializeSave } from '../src/save/format';
import { profileOf } from '../src/rules/profile';
import { setEra, leagueId } from '../src/league/era';
import type { LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb,mlb'); setEra(null); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
for (const league of ['npb', 'mlb'] as const) it(`carries actual ${league} v3 history into v4 without rewriting a completed fact`, () => {
  const raw = JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/save-${league}-${league}-2026-v3.json.gz`, import.meta.url))).toString());
  const before = digest(raw), stateBefore = digest(raw.snapshot.state);
  const loaded = parseSaveValue(raw), state = loaded.snapshot!.state as LeagueState;
  expect(loaded.migratedProfileFrom).toEqual({ league, from: `${league}-2026-v3`, to: profileOf(league).version });
  expect(state.leagueVersion).toBe(`${league}-2026-v4`);
  expect(state).not.toBe(raw.snapshot.state);
  state.leagueVersion = `${league}-2026-v3`;
  expect(digest(state)).toBe(stateBefore);
  expect(digest(raw)).toBe(before);
  state.leagueVersion = profileOf(league).version;
  expect(JSON.parse(serializeSave(loaded)).migratedProfileFrom).toBeUndefined();
  expect(leagueId()).toBe('kbo');
  raw.inputs = [{ at: raw.snapshot.at, kind: 'advance', data: {} }];
  expect(() => parseSaveValue(raw)).toThrow();
}, 90_000);
