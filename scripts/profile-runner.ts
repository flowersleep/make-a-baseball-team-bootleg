import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize, deserialize } from 'node:v8';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';
import type { ExpansionSettings, LeagueState } from '../src/league/state';
import type { ProfileCliLeague } from './profile-cli';
import { playProfileStudy } from './profile-study';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';

const options = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as {
  league: ProfileCliLeague; number: number; seasons: number; output: string; prefix: string; fresh: boolean; hash: string; root: string;
};
const seed = `${options.prefix}-${options.league}-${options.number}`;
const cacheDir = join(options.root, 'node_modules/.cache/profile-studies'); mkdirSync(cacheDir, { recursive: true });
// A diagnostic cache, never a user save. Include the source and Node version in its key.
const cache = join(cacheDir, `${options.hash}-${options.league}-${Buffer.from(seed).toString('hex')}.v8.gz`);
const initial = !options.fresh && existsSync(cache) ? deserialize(gunzipSync(readFileSync(cache))) as LeagueState :
  createLeague(seed, year => console.log(`${seed}: history ${year}`), options.league === 'npb' ? -2 : 0, false, undefined, { league: options.league });
if (options.fresh || !existsSync(cache)) writeFileSync(cache, gzipSync(serialize(initial), { level: 1 }));
setEra(initial);
const settings: ExpansionSettings = { name: 'Study Comets', short: 'Comets', color: '#6255A4',
  cityId: options.league === 'mlb' ? 'portland' : options.league === 'npb' ? NPB_CITIES[0]!.id : 'suwon',
  parentType: 'midsize', parentName: 'Study', stadium: 'existing', promotion: 'immediate',
  difficulty: 'normal', scenario: null, firing: false,
  ...(options.league === 'mlb' ? { financePlan: 'standard' as const } : {}),
  ...(options.league === 'npb' ? { profileAssignment: { league: 'central', farmGroup: 'east' } } : {}) };
let last = 0;
const result = playProfileStudy(initial, settings, options.seasons, row => {
  writeFileSync(join(options.output, `run-${options.number}.json`), JSON.stringify(row, null, 2));
  if (row.annual.length !== last) { last = row.annual.length; console.log(`${seed}: ${row.annual.at(-1)!.year} complete`); }
});
// Avoid the single-string ceiling on a decade of state. This audit artifact uses the Node codec;
// browser/native save validation is a separate production-path check in step 11.
writeFileSync(join(options.output, `end-${options.number}.v8.gz`), gzipSync(serialize(result.state), { level: 1 }));
