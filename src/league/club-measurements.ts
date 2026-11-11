import { openObservations } from './club-observation-archive';
import { leagueTerms } from '../rules/terms';
/** Read-only equipment scopes and summaries; hidden readings never enter a locked card's DOM. */
import type { LeagueState } from './state';
import type { Player } from '../model/types';
import type { ObservationPark,ObservationSeason } from './club-observations';
import { observationBalls } from './club-observations';
import { installedEquipment } from './club-equipment';
import { canRead,type Scope } from '../content/data/equipment';
import { k } from '../i18n';
import { batterModel,pitcherModel,spinModel,OBS_PITCHES } from '../content/data/observation-model';
import { armAngle } from './tracking';
import { fastballOf,repertoire } from './pitches';
export type ObservationPeriod='regular'|'farm'|'post'|'exhibition';
export function observationHistory(s:LeagueState,id:string){
 const p=s.players[id],out:{key:string;year:number;farm:boolean;period:ObservationPeriod;book:ObservationSeason}[]=[];
 const add=(year:number,period:ObservationPeriod,book:ObservationSeason|undefined)=>{if(book)out.push({key:`${year}:${period}`,year,farm:period==='farm',period,book});};
 add(s.year,'regular',s.lines[id]?.observed);add(s.year,'farm',s.futures?.lines[id]?.observed);
 add(s.year,'post',s.postLines?.[id]?.observed);if(s.exhibition)add(s.exhibition.year,'exhibition',s.exhibition.lines[id]?.observed);
 for(const row of p?.career??[])add(row.year,row.level?'farm':'regular',row.observed?openObservations(row.observed):undefined);
 for(const row of p?.post??[])add(row.year,'post',row.observed?openObservations(row.observed):undefined);
 const order:ObservationPeriod[]=['regular','farm','post','exhibition'];
 return out.sort((a,b)=>b.year-a.year||order.indexOf(a.period)-order.indexOf(b.period)).filter((r,i,a)=>a.findIndex(x=>x.key===r.key)===i);
}
export const measuredFarmLabel=()=>k(leagueTerms().farm);
export function measurementScope(s:LeagueState,id:string,book?:ObservationSeason):{scope:Scope;allowed:boolean;parks:ObservationPark[]} {
 const p=s.players[id],owned=installedEquipment(s),own=p?.teamId===s.user?.teamId;
 const scope:Scope=own?'own':p?.status==='amateur'?'amateur':p&&!p.teamId&&p.origin.kind==='foreign'?'overseas':canRead(owned,'league')?'league':'homeGames';
 const allowed=scope==='homeGames'?canRead(owned,scope)&&!!book?.parks[s.user?.teamId??'']:canRead(owned,scope);
 return {scope,allowed,parks:!allowed||!book?[]:scope==='homeGames'?[book.parks[s.user!.teamId]!]:Object.values(book.parks)};
}
const sums=(rows:ObservationPark[],key:'b'|'p'|'f'|'r')=>rows.reduce((all,row)=>{row[key]?.forEach((v,i)=>all[i]=(all[i]??0)+v);return all;},[] as number[]);
export function measurementSummary(parks:ObservationPark[],pitcher:boolean){
 const b=sums(parks,'b'),p=sums(parks,'p'),f=sums(parks,'f'),r=sums(parks,'r');
 const avg=(xs:number[],i:number,scale=1)=>xs[0]?xs[i]!/xs[0]!/scale:null;
 const spin:Record<string,number[]>={},fields:Record<string,number[]>={},angles:Record<string,number>={},form:Record<string,number[]>={};
 for(const park of parks){for(const [type,row] of Object.entries(park.spin??{}))if(!spin[type]||row[2]!>spin[type]![2]!)spin[type]=row;for(const [id,row] of Object.entries(park.field??{})){const into=fields[id]??=row.map(()=>0);row.forEach((v,i)=>into[i]!+=v);}
  for(const [angle,n] of Object.entries(park.attack??{}))angles[angle]=(angles[angle]??0)+n;
  for(const [date,row] of Object.entries(park.form??{})){const into=form[date]??=[0,0];into[0]!+=row[0]!;into[1]!+=row[1]!;}}
 return {batSpeed:avg(b,1,10),swingLength:avg(b,2,100),squaredUp:avg(b,3,10),attackAngle:avg(b,4,10),homeToFirst:avg(b,5,100),
  routeEfficiency:avg(f.length?f:b,f.length?4:6,10),throwSpeed:avg(f.length?f:b,f.length?5:7,10),popTime:avg(f.length?f:b,f.length?6:8,100),
  tempo:avg(p,1,10),drift:avg(p,2,100),chances:f[0]??0,catchProbability:avg(f,1,1000),made:f[2]??0,errors:f[3]??0,opportunities:r[0]??0,extra:r[1]??0,
  balls:parks.flatMap(p=>observationBalls(pitcher?p.against:p.ev)),spin,fields,angles,
  form:Object.entries(form).sort(([a],[b])=>a.localeCompare(b)).map(([date,row])=>({date,value:row[0]!/row[1]!/100,n:row[1]!}))};
}
/** Outside-game reports are estimates from the existing PUBLIC scouting report, never backfilled game records. */
export function scoutingMeasurement(p:Player){
 const t=p.scouting.tools,b={id:p.id,bats:p.bats==='좌'?'L' as const:'R' as const,contact:t.contact??50,power:t.power??50,eye:t.eye??50,speed:t.speed??50,defense:t.defense??50,pos:p.position??'DH' as const};
 const arm={id:p.id,throws:p.throws==='좌'?'L' as const:'R' as const,stuff:t.stuff??50,command:t.command??50,breaking:t.breaking??50,stamina:t.stamina??50,pitchLimit:90,observation:{angle:armAngle(p)??35,mix:[]}};
 const pitches=[fastballOf(p),...repertoire(p).map(x=>x.type)],spin=Object.fromEntries(pitches.map(type=>{const code=OBS_PITCHES.indexOf(type);return [String(code),spinModel(arm,code)];}));
 return {b:batterModel(b),p:pitcherModel(arm),spin};
}

/** Use the selected season and level, never today's run environment for a historical report. */
export function measuredRA9(s:LeagueState,year:number,farm:boolean,period:ObservationPeriod=farm?'farm':'regular'):number {
 let runs=0,outs=0;
 const lines=period==='post'?s.postLines:period==='exhibition'?s.exhibition?.lines:farm?s.futures?.lines:s.lines;
 if(year===s.year){for(const line of Object.values(lines??{})){runs+=line.pit?.r??0;outs+=line.pit?.outs??0;}}
 else for(const player of Object.values(s.players))for(const record of (period==='post'?player.post:player.career)??[])if(record.year===year&&(period==='post'||('level' in record?!!record.level:false)===farm)){runs+=record.pit?.r??0;outs+=record.pit?.outs??0;}
 return outs?runs*27/outs:4.5;
}
