/** A-fit uses the same public evaluation as opening day. September's larger
 * active list keeps the actual affiliate sizes; a missing place is allocated by
 * the already adopted largest-vacancy rule, never by creating a player. */
import type {USMarketContext} from './market-context';
import {US_LEVELS,type USOrganization} from './player-supply';
import {INITIAL_ROSTER_TARGETS} from './economy';
import {MINOR_LEVELS,USRuleError} from './types';
export function usMarketActiveSize(s:USMarketContext):26|28 {
 return s.playing&&s.date>=`${s.playing.year}-09-01`&&s.date<=s.playing.season.registration.closing?28:26;
}
export function usArrivalRosterSizes(s:USMarketContext,club:string,activeSize:26|28):Record<keyof USOrganization,number> {
 if(!s.playing)return {...INITIAL_ROSTER_TARGETS};
 return usReceivingRosterSizes(s,club,activeSize);
}
/** Read-only sizes for a proposed acquisition, including a winter vacancy.
 * Calling this does not relax the separate 175-player opening requirement. */
export function usReceivingRosterSizes(s:USMarketContext,club:string,activeSize:26|28):Record<keyof USOrganization,number> {
 const org=s.winter?.organizations[club];if(!org)throw new USRuleError('roster');
 const sizes=Object.fromEntries(US_LEVELS.map(l=>[l,l==='MLB'?activeSize:org[l].length])) as Record<keyof USOrganization,number>;
 let delta=s.personnel.rights[club]!.length-US_LEVELS.reduce((n,l)=>n+sizes[l],0);
 while(delta!==0){
  const level=[...MINOR_LEVELS].filter(l=>delta>0?sizes[l]<INITIAL_ROSTER_TARGETS[l]:sizes[l]>18).sort((a,b)=>delta>0?(INITIAL_ROSTER_TARGETS[b]-sizes[b])-(INITIAL_ROSTER_TARGETS[a]-sizes[a]):(sizes[b]-INITIAL_ROSTER_TARGETS[b])-(sizes[a]-INITIAL_ROSTER_TARGETS[a]))[0];
  if(!level)throw new USRuleError('roster');sizes[level]+=Math.sign(delta);delta-=Math.sign(delta);
 }
 return sizes;
}
