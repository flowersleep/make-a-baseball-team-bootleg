import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { MLB_PLAY_SEED, mlbInitial } from './mlb-shared';
import { hashLeague } from './golden';

const file = new URL('./fixtures/league-golden-mlb.json', import.meta.url);
it('reproduces fresh MLB history for its independent profile version', () => {
  const restore = registerProfileForTest(MLB_PROFILE);
  try {
    const hash = hashLeague(mlbInitial());
    const value = { league: 'mlb', version: MLB_PROFILE.version, seed: MLB_PLAY_SEED, shift: 0, hash };
    if (process.env.WRITE_PROFILE_GOLDEN === 'mlb') {
      const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
      if (old?.version === value.version && old.hash !== hash) throw new Error('MLB results changed without a profile version change');
      writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
    }
    expect(existsSync(file), 'Record with npm run golden:write -- --league mlb').toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(value);
  } finally { setEra(null); restore(); }
}, 600_000);
