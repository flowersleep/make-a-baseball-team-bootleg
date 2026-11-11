import {clubContentEnabled} from '../content/flags';
import {EXHIBITS,MUSEUM_SLOTS,exhibitValue} from '../content/systems/systems';
import {k} from '../i18n';
import type {LeagueState} from './state';
import type {StoredBox} from './boxscore';
export interface MuseumItem {id:string;date:string;player?:string}
export interface ClubMuseum {earned:MuseumItem[];display:string[]}
/** Awards belong to the club at the event; a manager's personal achievements do not. */
export function earnExhibit(s:LeagueState,id:string,date:string,team:string,player?:string):void{
 if(!clubContentEnabled()||!s.user||team!==s.user.teamId||!EXHIBITS.some(e=>e.id===id))return;
 const m=s.user.museum??={earned:[],display:[]};if(m.earned.some(e=>e.id===id))return;
 m.earned.push({id,date,...(player?{player}:{})});
}
export function museumSlots(s:LeagueState):number{
 if(!clubContentEnabled())return 0;
 const year=s.phase==='offseason'?s.year+1:s.year,p=s.user?.campus?.placements.find(p=>p.building==='museum'&&p.readyIn<=year);
 const level=p?(p.upgrade&&p.upgrade.readyIn<=year?p.upgrade.level:p.level):0;
 return MUSEUM_SLOTS[Math.min(2,level) as 0|1|2];
}
export function museumAttendance(s:LeagueState,team=s.user?.teamId):number{
 if(!clubContentEnabled()||!s.user||team!==s.user.teamId||!s.user.museum)return 0;
 const m=s.user.museum;
 return exhibitValue(m.display.slice(0,museumSlots(s)).flatMap(id=>m.earned.some(e=>e.id===id)?[EXHIBITS.find(e=>e.id===id)!.rarity]:[]));
}
export function displayExhibits(s:LeagueState,ids:string[]):void{
 const m=s.user?.museum;
 if(!clubContentEnabled()||!m||ids.length>museumSlots(s)||new Set(ids).size!==ids.length||ids.some(id=>!m.earned.some(e=>e.id===id)))throw Error(k('port.content.operations.invalidSelection'));
 m.display=[...ids];
}
export function museumGame(s:LeagueState,b:StoredBox):void{
 const u=s.user;if(!clubContentEnabled()||!u||b.home!==u.teamId)return;
 if(b.rhe[1][0]>b.rhe[0][0]&&b.line[1].length===b.line[0].length&&(b.line[1].at(-1)??0)>0)earnExhibit(s,'walkOffHelmet',b.date,u.teamId);
}
/** Backfill only season/team identities that the save actually records. */
export function museumSeason(s:LeagueState,year=s.year):void{
 const u=s.user;if(!clubContentEnabled()||!u)return;
 for(const h of s.history.filter(h=>h.year<=year)){
  if(h.champion===u.teamId)earnExhibit(s,'firstTitle',String(h.year),u.teamId);
  const id=h.awards?.mvp,p=id?s.players[id]:undefined;
  if(p&&p.career.some(c=>c.year===h.year&&!c.level&&c.teamId===u.teamId)&&new Set(p.career.filter(c=>c.year===h.year&&!c.level).map(c=>c.teamId)).size===1)earnExhibit(s,'mvpTrophy',String(h.year),u.teamId,p.id);
 }
 const retired=s.teams.find(t=>t.id===u.teamId)?.retiredNumbers?.find(r=>r.year<=year);
 if(retired)earnExhibit(s,'retired',String(retired.year),u.teamId,retired.playerId);
}
export function museumMilestone(s:LeagueState,key:string,at:number,date:string,team:string,player:string):void{
 const id=key==='hr'&&at===300?'hr300':key==='h'&&at===2000?'hits2000':key==='w'&&at===100?'wins100':null;
 if(id)earnExhibit(s,id,date,team,player);
}
export function validMuseum(value:unknown):boolean{
 if(value===undefined)return true;const m=value as ClubMuseum;
 return !!m&&Array.isArray(m.earned)&&m.earned.length<=EXHIBITS.length&&new Set(m.earned.map(e=>e?.id)).size===m.earned.length&&m.earned.every(e=>!!e&&EXHIBITS.some(x=>x.id===e.id)&&/^\d{4}(?:-\d{2}-\d{2})?$/.test(e.date)&&(e.player===undefined||typeof e.player==='string'))&&Array.isArray(m.display)&&m.display.length<=20&&new Set(m.display).size===m.display.length&&m.display.every(id=>m.earned.some(e=>e.id===id));
}
