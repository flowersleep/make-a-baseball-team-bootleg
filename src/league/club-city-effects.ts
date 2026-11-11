import {clubContentEnabled} from '../content/flags';
import {cityEffects,type CityState,type CityProject} from '../content/city/districts';
import {investmentEffect,investmentEventGoodwill} from './club-investments';
import type {LeagueState} from './state';
export type CityEffect=keyof Omit<CityProject['effects'],'popularity'>;
/** Base goodwill is stored only on the first city action. Old saves read their real saved investment count. */
export function cityGoodwill(s:LeagueState,year=s.year):number{
 const base=s.user?.city?.goodwill??30+5*(s.user?.spending?.cityCount??0);
 const projects=s.user?.city?cityEffects(s.user.city,year).goodwill??0:0;
 return Math.max(0,Math.min(100,base+projects+investmentEffect(s,'goodwill',s.user?.teamId,year)+investmentEventGoodwill(s,year)));
}
const effectCache=new WeakMap<CityState['projects'],{year:number;effects:ReturnType<typeof cityEffects>}>();
export function clubCityEffect(s:LeagueState,key:CityEffect,teamId=s.user?.teamId,year=s.year):number{
 if(!clubContentEnabled()||teamId!==s.user?.teamId||!s.user?.independent||!s.user.city)return 0;
 const state=s.user.city,old=effectCache.get(state.projects);if(old?.year===year)return old.effects[key]??0;
 const effects=cityEffects(state,year);effectCache.set(state.projects,{year,effects});return effects[key]??0;
}
/** Existing tier investments add their approved +5 once, without changing their original fan formula. */
export function noteLegacyCityInvestment(s:LeagueState):void{
 if(clubContentEnabled()&&s.user?.city)s.user.city={...s.user.city,goodwill:Math.min(100,s.user.city.goodwill+5)};
}
