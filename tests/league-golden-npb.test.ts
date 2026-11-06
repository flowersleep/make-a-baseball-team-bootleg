import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { npbInitial, NPB_PLAY_SEED } from './npb-shared';
import { hashLeague } from './golden';

const file = new URL('./fixtures/league-golden-npb.json', import.meta.url);
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
it('reproduces the native NPB history for its profile version', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb');
  const state = npbInitial(), hash = hashLeague(state);
  const value = { league: 'npb', version: NPB_PROFILE.version, seed: NPB_PLAY_SEED, shift: -2, hash };
  if (process.env.WRITE_PROFILE_GOLDEN === 'npb') {
    const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    if (old?.version === value.version && old.hash !== hash) throw new Error('NPB results changed without a profile version change');
    writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  }
  expect(existsSync(file), 'Record with npm run golden:write -- --league npb').toBe(true);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(value);
}, 300_000);
