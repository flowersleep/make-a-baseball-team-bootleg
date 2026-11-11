import {clubContentEnabled} from '../content/flags';
import {relationGraph,tradeShock,type Edge} from '../content/systems/systems';
import type {LeagueState} from './state';
export interface MentorRecord {senior:string;junior:string;date:string}
export function recordMentor(s:LeagueState,senior:string,junior:string,date:string):void{
 if(!clubContentEnabled())return;
 const list=s.mentors??=[];if(!list.some(m=>m.senior===senior&&m.junior===junior))list.push({senior,junior,date});
}
/** Screen-only. Seasons are intersected by team AND year; major and farm rows never double count. */
export function clubRelations(s:LeagueState,team=s.user?.teamId):Edge[]{
 if(!clubContentEnabled()||!team)return [];
 const players=Object.values(s.players).filter(p=>p.teamId===team),ids=new Set(players.map(p=>p.id)),years=new Map(players.map(p=>[p.id,new Set(p.career.map(c=>`${c.year}:${c.teamId}`))]));
 const together=[];
 for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){
  const a=players[i]!,b=players[j]!,seasons=new Set([...years.get(a.id)!].filter(y=>years.get(b.id)!.has(y)).map(y=>y.slice(0,4))).size;
  if(seasons>=4)together.push({a:a.id,b:b.id,seasons});
 }
 const related=(a:string,b:string)=>ids.has(a)||ids.has(b);
 return relationGraph({family:(s.families??[]).filter(t=>related(t.a,t.b)).map(t=>({a:t.a,b:t.b,tie:t.kind})),rivals:(s.playerRivals?.list??[]).filter(t=>related(t.a,t.b)),mentors:(s.mentors??[]).filter(t=>related(t.senior,t.junior)),together});
}
export function tradeRelations(s:LeagueState,leaving:string[]):{id:string;impact:number}[]{
 const edges=clubRelations(s),left=new Set(leaving),staying=new Set(Object.values(s.players).filter(p=>p.teamId===s.user?.teamId&&!left.has(p.id)).map(p=>p.id));
 return leaving.map(id=>({id,impact:tradeShock(edges,id,staying)})).filter(x=>x.impact!==0);
}
export function validMentors(value:unknown):boolean{
 return value===undefined||Array.isArray(value)&&value.every(m=>!!m&&typeof m.senior==='string'&&typeof m.junior==='string'&&m.senior!==m.junior&&/^\d{4}-\d{2}-\d{2}$/.test(m.date));
}
