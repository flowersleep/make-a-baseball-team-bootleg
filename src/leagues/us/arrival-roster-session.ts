/** A-fit begins only for clubs whose actual holdings changed. User approval is
 * never supplied by the CPU. Each arrival review has a saved unique serial. */
import type {USMarketContext} from './market-context';
import {proposeUSOpeningRoster} from './opening-roster-plan';
import {validateUSOpeningSession} from './opening-roster-session';
import {US_LEVELS} from './player-supply';
import {USRuleError} from './types';
export function prepareUSArrivalRoster(s:USMarketContext,clubs:readonly string[]):void {
 const live=s.playing,f=live?.freeAgency,w=s.winter;if(!live||!f||!w||w.opening&&w.opening.stage!=='ready')throw new USRuleError('roster');
 const affected=[...new Set(clubs)].sort();if(!affected.length||affected.some(c=>!live.clubs.some(row=>row.id===c)))throw new USRuleError('clubs');
 const plans=Object.fromEntries(affected.map(c=>[c,proposeUSOpeningRoster(s,c)]));
 if(w.opening)f.arrivalHistory=[...f.arrivalHistory,structuredClone(w.opening)];
 w.opening={version:1,year:live.year,createdOn:s.date,purpose:'arrival',serial:++f.arrivalSerial,affectedClubs:affected,stage:affected.includes(s.userClub)?'review':'resolving',plans,approved:affected.filter(c=>c!==s.userClub),notices:{},blocked:[]};
 validateUSOpeningSession(s);
}
export function usUnassignedMarketClubs(s:USMarketContext):string[]{
 const w=s.winter;if(!w)throw new USRuleError('roster');
 return s.clubs.filter(c=>s.personnel.rights[c.id]!.some(id=>!w.transactions.designated[id]&&!US_LEVELS.some(l=>w.organizations[c.id]![l].includes(id)))).map(c=>c.id);
}
