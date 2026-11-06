/** Reuse the original manager's lineup assignment, bench and pitcher inputs and the original PA engine.
 * This boundary supplies US rules and roster membership; it contains no replacement result probabilities. */
import { rng } from '../../draftroom';
import { SIM_VERSION } from '../../core/version';
import type { Player } from '../../model/types';
import type { ArmState, LeagueState, SeasonLine } from '../../league/state';
import { armIn, benchFor, bullpenFor, lineupFor } from '../../league/manager';
import { isPitcher, starterValue } from '../../league/players';
import { ENGINE } from '../../league/tuning';
import { simulateGame } from '../../league/engine/game';
import type { GameOut, PlayEvent, TeamIn } from '../../league/engine/types';
import { clutchEdge, bigGameEdge } from '../../league/traits';
import { NEUTRAL, type ParkLayout } from '../../league/layout';
import { USRuleError } from './types';
import { validISODate } from './calendar';

export interface USMatchState {
 seed:string;year:number;players:Record<string,Player>;
 arms:Record<string,ArmState>;rotation:Record<string,number>;lines:Record<string,SeasonLine>;
}
export interface USMatchRequest {
 id:string;date:string;home:{id:string;players:string[]};away:{id:string;players:string[]};
 postseason:boolean;framing:0|0.5|1;layout?:ParkLayout;keepLog?:boolean;
 /** Original Futures lineup behavior: use an available pitcher if fewer than nine hitters remain. */
 minorLeague?:boolean;
 regulationInnings?:7|9;
 /** MiLB uses the automatic runner in postseason as well; the major default does not. */
 extraInnings?:'automaticRunner'|'standard';
}
const between=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);

/** An ephemeral context for the shared lineup routine. No KBO registration, money or transaction code runs. */
function managerContext(s:USMatchState,postseason:boolean):LeagueState {
 return {sim:SIM_VERSION,seed:s.seed,year:s.year,phase:postseason?'postseason':'regular',players:s.players,
  teams:[],rosters:{},schedule:[],next:0,scores:[],lines:s.lines,arms:s.arms,rotation:s.rotation,
  injuries:{},away:{},countedThrough:null,postseason:[],history:[],international:[],user:null,pending:null,offseason:null,futures:null};
}

function starter(s:USMatchState,team:USMatchRequest['home'],date:string) {
 const pitchers=team.players.map(id=>s.players[id]!).filter(isPitcher);
 const rotation=[...pitchers].sort((a,b)=>Number(b.role==='SP')-Number(a.role==='SP')||starterValue(b.scouting.tools)-starterValue(a.scouting.tools)||a.id.localeCompare(b.id,'en')).slice(0,5);
 if(!rotation.length)throw new USRuleError('roster');
 const next=s.rotation[team.id]??0;
 let p:Player|undefined,index=next%rotation.length;
 for(let i=0;i<rotation.length;i++){
  const at=(next+i)%rotation.length,candidate=rotation[at]!;
  if(!s.arms[candidate.id]||between(s.arms[candidate.id]!.lastDate,date)>=5){p=candidate;index=at;break;}
 }
 if(!p){p=[...rotation].sort((a,b)=>(s.arms[a.id]?.lastDate??'').localeCompare(s.arms[b.id]?.lastDate??'')||a.id.localeCompare(b.id,'en'))[0]!;index=rotation.indexOf(p);}
 const rest=s.arms[p.id]?between(s.arms[p.id]!.lastDate,date):99;
 if(rest<=0)throw new USRuleError('roster');
 const limit=Math.max(55,Math.min(118,Math.round(ENGINE.starterLimit.base+((p.hidden.current.stamina??30)-50)*ENGINE.starterLimit.perStamina-(rest<5?18:0)-(Number(date.slice(5,7))<=4?5:0))));
 return {p,rotation,arm:armIn(p,limit),next:(index+1)%rotation.length};
}
function teamInput(context:LeagueState,team:USMatchRequest['home'],date:string,sp:ReturnType<typeof starter>,vs:'L'|'R',minorLeague=false):TeamIn {
 const lineup=lineupFor(context,team.players,undefined,minorLeague,vs,{date:!minorLeague&&context.phase==='regular'?date:undefined,neutralScouting:true});
 if(lineup.length!==9)throw new USRuleError('roster');
 const result:TeamIn={teamId:team.id,lineup,bench:benchFor(context,team.players,lineup),starter:sp.arm,
  bullpen:bullpenFor(context,team.id,team.players,date,new Set(sp.rotation.map(p=>p.id)))};
 for(const b of [...result.lineup,...(result.bench??[])]){
  const p=context.players[b.id]!;b.clutch=clutchEdge(p);
  const edge=context.phase==='postseason'?bigGameEdge(p):0;b.contact+=edge;b.power+=edge;b.eye+=edge;
 }
 for(const a of [result.starter,...result.bullpen]){
  const p=context.players[a.id]!;a.clutch=clutchEdge(p);
  const edge=context.phase==='postseason'?bigGameEdge(p):0;a.stuff+=edge;a.command+=edge;
 }
 return result;
}

/** Pure with respect to league state: callers commit the result and arm/rotation updates together. */
export function playUSMatch(s:USMatchState,request:USMatchRequest):{box:GameOut;log:PlayEvent[];arms:Record<string,ArmState>;rotation:Record<string,number>} {
 const ids=[...request.home.players,...request.away.players];
 if(request.home.id===request.away.id||!request.id||!validISODate(request.date)||new Set(ids).size!==ids.length||ids.some(id=>!s.players[id]))throw new USRuleError('roster');
 if(request.regulationInnings!==undefined&&![7,9].includes(request.regulationInnings))throw new USRuleError('calendar');
 if(request.extraInnings!==undefined&&!['automaticRunner','standard'].includes(request.extraInnings))throw new USRuleError('calendar');
 const context=managerContext(s,request.postseason),home=starter(s,request.home,request.date),away=starter(s,request.away,request.date);
 const log:PlayEvent[]=[];
 const automatic=request.extraInnings?request.extraInnings==='automaticRunner':!request.postseason;
 const box=simulateGame({gameId:request.id,home:teamInput(context,request.home,request.date,home,away.arm.throws,request.minorLeague),away:teamInput(context,request.away,request.date,away,home.arm.throws,request.minorLeague),maxInnings:null,regulationInnings:request.regulationInnings,park:1,layout:request.layout??NEUTRAL,threeBatter:true,ghostFrom:automatic?(request.regulationInnings??9)+1:undefined,framing:request.framing,balls:rng(`${s.seed}|us-ball|${request.id}`)},rng(`${s.seed}|us-game|${request.id}`),request.keepLog?log:undefined);
 const arms:Record<string,ArmState>={};
 for(const side of [box.home,box.away])for(const p of side.pitching){const old=s.arms[p.id];arms[p.id]={lastDate:request.date,lastPitches:p.pitches,streak:old&&between(old.lastDate,request.date)===1?old.streak+1:1};}
 return {box,log,arms,rotation:{[request.home.id]:home.next,[request.away.id]:away.next}};
}
