import type {LeagueState} from './state';
/** Preserve the original scenarios' deliberately reduced income/market resources.
 * After the verdict the source game continues as a free game. No new goal or score. */
export function limitedClubIncome(s:LeagueState):boolean{
 const u=s.user;
 return !!u&&['recession','unpopular','ulleung'].includes(u.settings.scenario??'')&&(!u.scenario||u.scenario.status==='active');
}
export const addsClubIncome=(effects:Partial<Record<string,number>>):boolean=>
 ['attendance','fanInterest','popularity','footfall','premiumRevenue','concessionRevenue','merchRevenue','sponsorRevenue'].some(key=>(effects[key]??0)>0);
