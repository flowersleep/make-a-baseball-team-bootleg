/** The accepted real 2026 domestic alignment for the thirty-club pre-expansion history.
 * Branding is deliberately absent; numeric source identities map to fictional parent clubs.
 * This does not change the separately approved M1 format after expansion to 32 clubs.
 */
import data from './data/domestic-affiliates-2026.json';
import {USRuleError,type MinorLevel} from './types';
import type {USLevel} from './player-supply';
export interface HistoricalAffiliate {id:number;club:string;level:MinorLevel;league:number;division:number}
export function historicalAffiliates():HistoricalAffiliate[]{return structuredClone(data.affiliates) as HistoricalAffiliate[];}
export function historicalAffiliate(club:string,level:USLevel):HistoricalAffiliate {
 const found=data.affiliates.find(a=>a.club===club&&a.level===level);
 if(!found)throw new USRuleError('clubs');return {...found} as HistoricalAffiliate;
}
export function historicalMinorLeagues(){return structuredClone(data.leagues);}
