/* The league golden master: a fixed seed built to 2026 opening day, hashed. Shared by the test and
   scripts/write-league-golden.ts. */
import { createHash } from 'node:crypto';
import { createLeague } from '../src/league/history';
import type { LeagueState } from '../src/league/state';

export const GOLDEN_SEED = 'golden-league';
/** Compare the original simulation payload to its original unchanged golden hash. The port adds observational
 * trace metadata to stored play events (including international watch logs); no existing field is omitted. */
export function sourceSimulationJSON(s:unknown):string {
  return JSON.stringify(s,function(this:{k?:string},key:string,value:unknown){
    if(key==='trace'&&['pa','pitch','sub'].includes(this.k??'')&&value&&typeof value==='object'&&(value as {version?:number}).version===1)return undefined;
    return value;
  });
}
export const hashLeague = (s: LeagueState) => createHash('sha256').update(sourceSimulationJSON(s)).digest('hex');
export const goldenHash = () => hashLeague(createLeague(GOLDEN_SEED));
