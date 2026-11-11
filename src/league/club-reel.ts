import {clubContentEnabled} from '../content/flags';
import {reelOf,type PlayMoment} from '../content/systems/systems';
import type {LeagueState} from './state';
import type {StoredBox} from './boxscore';
import type {PlayEvent} from './engine/types';
export interface ReelMoment extends PlayMoment {play:number;event:PlayEvent;impact:number}
export interface ClubReel {year:number;moments:ReelMoment[];games:Record<string,{box:StoredBox;log?:PlayEvent[]}>}
/** Existing logs have no WPA. Rank by recorded run swing, then inning; never invent a probability. */
export function observeReel(s:LeagueState,box:StoredBox,log?:PlayEvent[]):void{
 const u=s.user;if(!clubContentEnabled()||!u||!log||box.home!==u.teamId&&box.away!==u.teamId)return;
 const year=Number(box.date.slice(0,4)),work=u.reelWork?.year===year?u.reelWork:{year,moments:[],games:{}} as ClubReel;
 const plays=log.flatMap((event,play):ReelMoment[]=>{
  if(event.k!=='pa')return [];
  const mine=event.top?box.away===u.teamId:box.home===u.teamId;
  const walkOff=play===log.length-1&&!event.top&&box.rhe[1][0]>box.rhe[0][0]&&event.runs>0;
  const kind:PlayMoment['kind']=walkOff?'walkOff':event.res==='HR'?'homeRun':event.res==='DP'?'doublePlay':event.res==='K'?'strikeout':'other';
  if(kind==='other'&&!event.runs)return [];
  const good=mine?event.runs>0:kind==='strikeout'||kind==='doublePlay';if(!good)return [];
  return [{gameId:box.id,date:box.date,play,event,kind,mine:true,postseason:s.phase==='postseason',impact:event.runs+event.i/100}];
 });
 if(!plays.length)return;
 const selected=reelOf([...work.moments.filter(m=>m.gameId!==box.id),...plays]) as ReelMoment[];
 const needed=new Set(selected.map(m=>m.gameId)),games={...work.games,[box.id]:{box,log}};
 for(const id of Object.keys(games))if(!needed.has(id))delete games[id];
 u.reelWork={year,moments:selected,games};
}
export function closeReel(s:LeagueState):void{
 if(!clubContentEnabled()||!s.user)return;
 if(s.user.reelWork?.year===s.year){s.user.reel=s.user.reelWork;delete s.user.reelWork;}
}
export function validReel(value:unknown):boolean{
 if(value===undefined)return true;const r=value as ClubReel;
 return !!r&&Number.isInteger(r.year)&&Array.isArray(r.moments)&&r.moments.length<=5&&!!r.games&&typeof r.games==='object'&&Object.keys(r.games).length<=5&&r.moments.every(m=>!!m&&typeof m.gameId==='string'&&Number.isInteger(m.play)&&m.play>=0&&!!m.event&&Number.isFinite(m.impact)&&!!r.games[m.gameId]?.box&&(r.games[m.gameId]!.log===undefined||Array.isArray(r.games[m.gameId]!.log)));
}
