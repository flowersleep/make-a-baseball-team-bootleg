import {limitedClubIncome,addsClubIncome} from './club-scenario-limits';
import { k } from '../i18n';
import { hashUnit } from '../draftroom';
import { clubContentEnabled } from '../content/flags';
import { contentMoney } from '../content/money';
import { CITY_PROJECTS,cityProblem,startProject,type CityState } from '../content/city/districts';
import {cityGoodwill} from './club-city-effects';
export {cityGoodwill,clubCityEffect,noteLegacyCityInvestment} from './club-city-effects';
import { clubState } from './fans';
import { SPEND } from './spending';
import { profileUserSpendingCash,payProfileUserExpense } from './profile-user-payment';
import { scenarioOf } from './scenarios';
import type { LeagueState } from './state';
export function viewCity(s:LeagueState):CityState{
 const u=s.user;
 return {...u?.city,goodwill:cityGoodwill(s),projects:u?.city?.projects??[],independent:u?.independent,cityYear:u?.spending?.cityYear,cityCount:u?.spending?.cityCount};
}
export function syncClubCity(s:LeagueState):void{
 if(!clubContentEnabled()||!s.user||s.user.city)return;
 s.user.city={goodwill:Math.min(100,30+5*(s.user.spending?.cityCount??0)),projects:[]};
}
export function cityProjectProblem(s:LeagueState,id:string):string|null{
 if(!clubContentEnabled()||!s.user)return 'disabled';
 if(s.phase!=='offseason')return 'winter';
 if(scenarioOf(s)?.locked.includes('firing'))return 'closed';
 const p=CITY_PROJECTS.find(p=>p.id===id);if(!p)return 'unknown';
 if(limitedClubIncome(s)&&addsClubIncome(p.effects))return 'scenario';
 const problem=cityProblem(viewCity(s),id,s.year);if(problem)return problem;
 return profileUserSpendingCash(s)<contentMoney(p.cost)?'cash':null;
}
export function cityProjectReason(problem:string):string{
 if(problem==='scenario')return k('port.content.scenario.incomeLocked');
 if(problem==='winter')return k('port.content.campus.blockWinter');
 if(problem==='cash')return k('port.content.campus.blockCash');
 if(problem==='closed')return k('port.content.city.ui.closed');
 if(problem==='thisWinter')return k('port.content.city.ui.used');
 if(problem==='goodwill')return k('port.content.city.ui.goodwillLow');
 if(problem==='built')return k('port.content.city.ui.built');
 return k('port.content.invest.ui.unavailable');
}
export function requestCityProject(s:LeagueState,id:string):void{
 const problem=cityProjectProblem(s,id);if(problem)throw Error(cityProjectReason(problem));
 const u=s.user!,p=CITY_PROJECTS.find(p=>p.id===id)!,before=viewCity(s);
 syncClubCity(s);
 if(p.request&&hashUnit(`${s.seed}|club-content:city:${u.teamId}:${id}:${s.year}`)>=Math.min(.9,before.goodwill/100)){
  (u.spending??={}).cityYear=s.year;
  (u.log??=[]).push({year:s.year,text:k('port.content.city.ui.denied',{name:p.label})});return;
 }
 const result=startProject(before,id,s.year,SPEND.city.fade),cost=contentMoney(p.cost);
 if(!payProfileUserExpense(s,cost,'city-capital',`city:${id}:${s.year}`))u.fund-=cost;
 u.city={...u.city!,projects:result.state.projects};
 const sp=u.spending??={};sp.cityYear=s.year;sp.cityCount=result.state.cityCount;sp.cityTotal=(sp.cityTotal??0)+cost;
 const club=clubState(s,u.teamId);club.popularity=Math.round(club.popularity*(1+result.popularity));
 const label=k('port.content.city.ui.started',{name:p.label,year:s.year+p.build});
 u.ledger.push({year:s.year,label,amount:-cost,capital:true});(u.log??=[]).push({year:s.year,text:label});
}
export function validClubCity(value:unknown):boolean{
 if(value===undefined)return true;const c=value as CityState;
 if(!c||!Number.isFinite(c.goodwill)||c.goodwill<0||c.goodwill>100||!Array.isArray(c.projects)||c.projects.length>CITY_PROJECTS.length)return false;
 const ids=new Set<string>();return c.projects.every(p=>{
  if(!p||!CITY_PROJECTS.some(d=>d.id===p.id)||ids.has(p.id)||!Number.isInteger(p.readyIn)||p.readyIn<1800||p.readyIn>10000)return false;
  ids.add(p.id);return true;
 });
}
