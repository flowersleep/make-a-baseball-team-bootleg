/** DC1 fixed fictional counterpart classes, adopted by the user. No real club
 * brands or real revenue-sharing cash are embedded in the simulation. */
import locations from './data/locations.json';
import type {USQOClassification} from './amateur-rules';
import {USRuleError} from './types';
// Official 2026 original CB assignments, before trades or QO penalties:
// https://www.mlb.com/news/mlb-draft-competitive-balance-rounds-set-for-2026
const A=new Set(['cle','kc','ari','stl','bal','pit','col'].map(id=>'us:'+id));
const B=new Set(['mil','sea','det','cin','mia','tb','sac','min'].map(id=>'us:'+id));
const originals=new Set(locations.map(row=>'us:'+row[0]));
export function usFixedClubClassification(clubId:string,cbtPayor:boolean,expansionIds:readonly string[]=[]):USQOClassification {
 if(typeof cbtPayor!=='boolean'||!originals.has(clubId)&&!expansionIds.includes(clubId))throw new USRuleError('clubs');
 return {payee:A.has(clubId)||B.has(clubId)||expansionIds.includes(clubId),cbtPayor};
}
export function usInitialCompetitiveBalanceRound(clubId:string,expansionIds:readonly string[]=[]):'A'|'B'|null {
 usFixedClubClassification(clubId,false,expansionIds);
 return A.has(clubId)?'A':B.has(clubId)||expansionIds.includes(clubId)?'B':null;
}
