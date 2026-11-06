/** Major and all five minor levels share the source engine but keep independent standings and statistics. */
import type { Player } from '../../model/types';
import { emptyBat,emptyPit,addInto,type SeasonLine,type ArmState } from '../../league/state';
import type { GameOut, TeamBox, PlayEvent } from '../../league/engine/types';
import { addBatted,emptyBatted } from '../../league/battedball';
import { addField,emptyField } from '../../league/fielding';
import { playUSMatch } from './engine-adapter';
import {orderUSFixtures,type USSeasonGame} from './fixtures';
import { USRuleError, type USClub } from './types';
import { US_LEVELS,type USLevel,type USOrganization } from './player-supply';
import { checkMajorRoster } from './roster';
import { isPitcher } from '../../league/players';
import { validISODate,addCalendarDays } from './calendar';
import { registrationLedger,registerDay,playerYearService,type USRegistrationLedger,type USDayStatus } from './service-ledger';
import { addSplits } from '../../league/season';
import type {USQualificationSnapshot} from './qualification';
import type {USPostseasonEligibility,USMajorPostseason} from './postseason-flow';
import type {USM1Postseason} from './minor-postseason';
import type {MinorLevel} from './types';
import type {USHistoricalMinorPostseason} from './historical-minor-postseason';
import type {USLiveSeasonAdministration} from './live-season-administration';
import type {USRosterTransactionBook} from './roster-transactions';

export type {USSeasonGame} from './fixtures';
export interface USScore {id:string;date:string;level:USLevel;home:string;away:string;hs:number;as:number;innings:number;gameNumber?:1|2}
export interface USSeason {
 seed:string;year:number;clubs:USClub[];players:Record<string,Player>;organizations:Record<string,USOrganization>;
 schedule:USSeasonGame[];next:number;scores:USScore[];arms:Record<string,ArmState>;rotation:Record<string,number>;
 lines:Record<USLevel,Record<string,SeasonLine>>;
 reserve40:Record<string,string[]>;twoWayQualified:string[];
 /** E1 preparation: all organizations have affiliates, but only these clubs play in the major league. */
 majorParticipants?:string[];
 /** E1 club IDs whose 26 prospective major players train without major games or service. */
 trainingReserve?:string[];
 foundingTraining?:import('./founding-training').USFoundingTraining;
 registration:USRegistrationLedger;
 /** First US signing dates from the entry ledger. Older validated fixtures may omit this map. */
 firstSignedOn?:Record<string,string>;
 qualification?:USQualificationSnapshot;
 postseasonEligibility?:USPostseasonEligibility;
 postseason?:USMajorPostseason;
 minorPostseasons?:Partial<Record<MinorLevel,USM1Postseason>>;
 historicalMinorPostseason?:USHistoricalMinorPostseason;
 liveAdministration?:USLiveSeasonAdministration;
 /** Dated roster decisions travel with the same season and save as their payroll. */
 rosterTransactions?:USRosterTransactionBook;
 /** Actual first major appearance in this season, captured from game boxes. */
 firstMajorAppearances?:Record<string,{date:string;clubId:string}>;
 prospectRanking?:import('./prospect-ranking').USProspectRanking;
}
/** E1 keeps 32 affiliate organizations while major standings/brackets use the 30 participants. */
export function majorUSSeasonView(s:USSeason):USSeason {return s.majorParticipants?{...s,clubs:s.clubs.filter(c=>s.majorParticipants!.includes(c.id))}:s;}
export function createUSSeason(input:Pick<USSeason,'seed'|'year'|'clubs'|'players'|'organizations'|'schedule'|'reserve40'|'twoWayQualified'|'firstSignedOn'|'majorParticipants'|'trainingReserve'>):USSeason {
 const clubIds=new Set(input.clubs.map(c=>c.id)),playerIds=new Set<string>();
 if(clubIds.size!==input.clubs.length||!input.seed||!Number.isSafeInteger(input.year))throw new USRuleError('clubs');
 if(input.majorParticipants&&(new Set(input.majorParticipants).size!==input.majorParticipants.length||!input.majorParticipants.length||input.majorParticipants.some(id=>!clubIds.has(id))||input.schedule.some(g=>g.level==='MLB'&&(!input.majorParticipants!.includes(g.home)||!input.majorParticipants!.includes(g.away)))))throw new USRuleError('clubs');
 if(input.trainingReserve&&(new Set(input.trainingReserve).size!==input.trainingReserve.length||input.trainingReserve.some(id=>!clubIds.has(id)||!input.majorParticipants||input.majorParticipants.includes(id))))throw new USRuleError('roster');
 for(const c of input.clubs)for(const level of US_LEVELS){
  const ids=input.organizations[c.id]?.[level];
  if(!ids||ids.length<18)throw new USRuleError('roster');
  for(const id of ids){if(!input.players[id]||playerIds.has(id))throw new USRuleError('roster');playerIds.add(id);}
 }
 for(const club of input.clubs){
  const forty=input.reserve40[club.id],owned=new Set(Object.values(input.organizations[club.id]!).flat());
  if(!forty||forty.length>40||new Set(forty).size!==forty.length||forty.some(id=>!owned.has(id))||input.organizations[club.id]!.MLB.some(id=>!forty.includes(id)))throw new USRuleError('roster');
 }
 const schedule=orderUSFixtures(input.schedule,input.year,clubIds);
 for(const [id,date] of Object.entries(input.firstSignedOn??{}))if(!input.players[id]||!validISODate(date)||date<=input.players[id]!.birthday)throw new USRuleError('contract');
 const majorDates=input.schedule.filter(g=>g.level==='MLB').map(g=>g.date).sort();
 if(!majorDates.length)throw new USRuleError('calendar');
 return {...input,schedule,next:0,scores:[],arms:{},rotation:{},firstMajorAppearances:{},lines:Object.fromEntries(US_LEVELS.map(l=>[l,{}])) as USSeason['lines'],registration:registrationLedger(majorDates[0]!,majorDates.at(-1)!)};
}

/** Advance calendar registration independently of the number of games, including rest days.
 * Roster actions are resolved before the day's play; a repeated game date cannot credit a day twice. */
export function advanceUSRegistration(s:USSeason,date:string):void {
 if(!validISODate(date))throw new USRuleError('calendar');
 const through=date>s.registration.closing?s.registration.closing:date;
 if(s.registration.through&&through<s.registration.through)throw new USRuleError('calendar');
 if(through<s.registration.opening||through===s.registration.through)return;
 const statuses:Record<string,USDayStatus>={};
 for(const club of s.clubs){
  const forty=new Set(s.reserve40[club.id]);
  // E1-O is the approved preparation-only exception for both expansion organizations.
  // Their 40-man assignments do not consume options or grant major service that year.
  for(const [level,ids] of Object.entries(s.organizations[club.id]!))for(const id of ids)statuses[id]=s.trainingReserve?.includes(club.id)?'minor':level==='MLB'?'active':forty.has(id)?'optioned':'minor';
 }
 for(const ids of Object.values(s.foundingTraining?.rosters??{}))for(const id of ids){if(statuses[id])throw new USRuleError('roster');statuses[id]='minor';}
 for(let day=s.registration.through?addCalendarDays(s.registration.through,1):s.registration.opening;day<=through;day=addCalendarDays(day,1)){
  const daily={...statuses};
  for(const [id,d] of Object.entries(s.rosterTransactions?.designated??{})){
   if(!s.players[id]||daily[id]||d.from>day)throw new USRuleError('roster');
   daily[id]='designated';
  }
  const eligible=s.firstSignedOn?Object.fromEntries(Object.entries(daily).map(([id,status])=>{
   const signed=s.firstSignedOn?.[id];return [id,signed&&day<signed?'unattached':status];
  })) as Record<string,USDayStatus>:daily;
  registerDay(s.registration,day,eligible);
 }
 for(const club of s.clubs.filter(c=>!s.trainingReserve?.includes(c.id)))for(const id of s.organizations[club.id]!.MLB){
  const line=s.lines.MLB[id]??={teamId:club.id,days:0,lost:0,bat:null,pit:null};
  line.days=playerYearService(s.registration,id).service.days;
 }
}

function addBox(lines:Record<string,SeasonLine>,box:TeamBox):void {
 const get=(id:string)=>lines[id]??={teamId:box.teamId,days:0,lost:0,bat:null,pit:null};
 for(const b of box.batting){
  const bat=get(b.id).bat??=emptyBat();
  const {id:_id,pos,split,sub,bip,fld,spray:_spray,hrSeq:_hrSeq,...counts}=b;
  addInto(bat,counts);if(b.pa>0||sub)bat.g++;
  if(split)addSplits(bat,split);
  if(!sub)(bat.posG??={})[pos]=(bat.posG?.[pos]??0)+1;
  if(bip)addBatted(bat.bip??=emptyBatted(),bip);if(fld)addField(bat.fld??=emptyField(),fld);
 }
 for(const p of box.pitching){
  const pit=get(p.id).pit??=emptyPit();const {id:_id,split,bip,...counts}=p;
  addInto(pit,counts);pit.g++;if(bip)addBatted(pit.bip??=emptyBatted(),bip);
  if(split)addSplits(pit,split);
 }
}
/** Results commit once. Invalid rosters leave the next game, scores and arm state unchanged. */
export function nextUSGame(s:USSeason,framing:0|0.5|1,keepLog=false):{box:GameOut;log:PlayEvent[]}|null {
 const fixture=s.schedule[s.next];if(!fixture)return null;
 const level=fixture.level;
 for(const club of [fixture.home,fixture.away])for(const id of s.organizations[club]![level])if(s.firstSignedOn?.[id]&&fixture.date<s.firstSignedOn[id]!)throw new USRuleError('contract');
 if(level==='MLB')for(const club of [fixture.home,fixture.away]){
  const active=s.organizations[club]!.MLB,forty=s.reserve40[club]!;
  const roster=[...new Set([...forty,...active])].map(id=>({id,role:s.twoWayQualified.includes(id)?'twoWay' as const:isPitcher(s.players[id]!)?'pitcher' as const:'position' as const,on40:forty.includes(id),active:active.includes(id),majorIL:null}));
  if(!checkMajorRoster(roster,Number(fixture.date.slice(5,7))>=9,false))throw new USRuleError('roster');
 }
 const rotation=Object.fromEntries([fixture.home,fixture.away].map(id=>[id,s.rotation[id+':'+level]??0]));
 const result=playUSMatch({...s,rotation,lines:s.lines[level]}, {id:fixture.id,date:fixture.date,home:{id:fixture.home,players:s.organizations[fixture.home]![level]},away:{id:fixture.away,players:s.organizations[fixture.away]![level]},regulationInnings:fixture.regulationInnings,minorLeague:level!=='MLB',postseason:false,framing,keepLog});
 advanceUSRegistration(s,fixture.date);
 addBox(s.lines[level],result.box.home);addBox(s.lines[level],result.box.away);
 if(level==='MLB')recordUSMajorAppearances(s,fixture.date,result.box);
 Object.assign(s.arms,result.arms);
 // Independent rotation counters per affiliate, even though the organization ID is shared.
 for(const [id,next] of Object.entries(result.rotation))s.rotation[id+':'+level]=next;
 s.scores.push({id:fixture.id,date:fixture.date,level,home:fixture.home,away:fixture.away,hs:result.box.home.runs,as:result.box.away.runs,innings:result.box.innings,...(fixture.gameNumber?{gameNumber:fixture.gameNumber}:{})});s.next++;
 return {box:result.box,log:result.log};
}
export function recordUSMajorAppearances(s:Pick<USSeason,'firstMajorAppearances'>,date:string,game:GameOut):void {
 for(const box of [game.home,game.away])for(const id of [...box.batting.map(b=>b.id),...box.pitching.map(p=>p.id)])(s.firstMajorAppearances??={})[id]??={date,clubId:box.teamId};
}
export function usStandings(s:Pick<USSeason,'clubs'|'scores'>,level:USLevel) {
 const rows=Object.fromEntries(s.clubs.map(c=>[c.id,{...c,w:0,l:0,rf:0,ra:0,g:0}]));
 for(const game of s.scores.filter(g=>g.level===level)){
  const h=rows[game.home]!,a=rows[game.away]!;h.g++;a.g++;h.rf+=game.hs;h.ra+=game.as;a.rf+=game.as;a.ra+=game.hs;
  if(game.hs>game.as){h.w++;a.l++;}else{h.l++;a.w++;}
 }
 // This is a display ordering only. Postseason qualification uses the separate tiebreak resolver.
 return Object.values(rows).sort((a,b)=>b.w/Math.max(1,b.g)-a.w/Math.max(1,a.g)||a.id.localeCompare(b.id,'en'));
}
