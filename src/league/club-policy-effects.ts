import {clubContentEnabled} from '../content/flags';
import {POLICIES,type PolicyCard} from '../content/systems/systems';
import type {LeagueState} from './state';
export type PolicyEffect=keyof PolicyCard['effects'];
const table=new Map(POLICIES.map(p=>[p.id,p]));
const cache=new WeakMap<string[],PolicyCard['effects']>();
/** Only the user's selected front-office policy; no pitch-time lookups or extra random draws. */
export function policyEffect(s:LeagueState,key:PolicyEffect,team=s.user?.teamId):number{
 const u=s.user;if(!clubContentEnabled()||!u||team!==u.teamId||!u.policies||key==='boardPressure'&&u.independent)return 0;
 let sum=cache.get(u.policies);if(!sum){sum={};for(const id of u.policies)for(const [k,n] of Object.entries(table.get(id)?.effects??{}))sum[k as PolicyEffect]=(sum[k as PolicyEffect]??0)+n;cache.set(u.policies,sum);}
 return sum[key]??0;
}
export function validPolicies(value:unknown):boolean{
 return value===undefined||Array.isArray(value)&&value.length<=3&&value.every(id=>typeof id==='string'&&table.has(id))&&new Set(value).size===value.length;
}
