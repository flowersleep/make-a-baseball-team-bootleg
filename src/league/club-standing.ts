import {clubContentEnabled} from '../content/flags';
import type {Standing} from '../content/front/offers';
import {clubState} from './fans';
import {FANS} from './tuning';
import type {LeagueState} from './state';

export interface IndustryActivity {year:number;delta:number;seen:string[]}
const clamp=(x:number)=>Math.max(0,Math.min(100,x));
export const industryOf=(s:LeagueState)=>clamp(s.user?.industry??50);
/** The existing fan base times mood, relative to the original average, is a display scale only. */
export function clubStanding(s:LeagueState):Standing{
 const u=s.user;if(!u)return {board:null,fans:50,industry:50};
 const fans=clubState(s,u.teamId);
 return {board:u.independent?null:u.trust??50,fans:clamp(50*fans.popularity*(1+fans.interest)/FANS.averagePopularity),industry:industryOf(s)};
}
export function setStanding(s:LeagueState,next:Standing):void{
 if(!clubContentEnabled()||!s.user)return;
 const before=clubStanding(s),u=s.user;
 if(!u.independent&&next.board!==null)u.trust=clamp(next.board);
 u.industry=clamp(next.industry);
 if(next.fans!==before.fans){const fans=clubState(s,u.teamId),scale=50*fans.popularity/FANS.averagePopularity;if(scale>0)fans.interest=Math.max(FANS.interestMin,Math.min(FANS.interestMax,fans.interest+(next.fans-before.fans)/scale));}
}
/** Only completed, identified transactions count. Card/offer changes are separate from this annual net cap. */
export function noteIndustry(s:LeagueState,id:string,change:1|-2,year=s.year):void{
 if(!clubContentEnabled()||!s.user)return;
 const u=s.user;
 if(u.industryActivity&&u.industryActivity.year>year)return;
 const row=u.industryActivity?.year===year?u.industryActivity:{year,delta:0,seen:[]};
 if(row.seen.includes(id))return;
 const next=Math.max(-5,Math.min(5,row.delta+change));
 u.industry=clamp(industryOf(s)+next-row.delta);
 u.industryActivity={year,delta:next,seen:[...row.seen,id]};
}
export const industryTradeFactor=(s:LeagueState)=>clubContentEnabled()?1+(industryOf(s)-50)/1000:1;
export function validStanding(value:{industry?:unknown;industryActivity?:unknown}):boolean{
 if(value.industry!==undefined&&(typeof value.industry!=='number'||!Number.isFinite(value.industry)||value.industry<0||value.industry>100))return false;
 if(value.industryActivity===undefined)return true;
 const r=value.industryActivity as IndustryActivity;
 return !!r&&Number.isInteger(r.year)&&r.year>=1800&&r.year<=9999&&Number.isInteger(r.delta)&&Math.abs(r.delta)<=5&&Array.isArray(r.seen)&&r.seen.length<=10000&&r.seen.every(v=>typeof v==='string'&&v.length<=1000)&&new Set(r.seen).size===r.seen.length;
}
