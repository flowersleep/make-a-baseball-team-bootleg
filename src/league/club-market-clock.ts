import {clubContentEnabled} from '../content/flags';
import type {LeagueState} from './state';
const dates=new WeakMap<LeagueState,string>();
/** Ephemeral scope for an actual rest-day market round. Never persisted, never advances games. */
export const clubMarketDate=(s:LeagueState)=>clubContentEnabled()?dates.get(s):undefined;
export function withClubMarketDate<T>(s:LeagueState,date:string,run:()=>T):T{
 const old=dates.get(s);dates.set(s,date);try{return run();}finally{if(old)dates.set(s,old);else dates.delete(s);}
}
