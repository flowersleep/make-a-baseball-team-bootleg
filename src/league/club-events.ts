import {k} from '../i18n';
import {hashUnit} from '../draftroom';
import {clubContentEnabled} from '../content/flags';
import {contentMoney} from '../content/money';
import {BOARD_EVENTS,eventsFor,type BoardEvent} from '../content/systems/systems';
import {clubStanding,setStanding} from './club-standing';
import {CAPTAIN} from './captains';
import {clubState} from './fans';
import {payProfileUserExpense,profileUserSpendingCash} from './profile-user-payment';
import type {LeagueState} from './state';
export interface ClubEventRecord {id:string;year:number;phase:'season'|'winter';date:string;answer?:0|1;expired?:boolean}
export interface ClubEvents {records:ClubEventRecord[];pending?:ClubEventRecord;checked?:string;ticket?:{year:number;share:number}}
const phaseOf=(s:LeagueState)=>s.phase==='offseason'?'winter' as const:'season' as const;
function condition(s:LeagueState,e:BoardEvent):boolean{
 const u=s.user!;
 switch(e.condition){
  case 'losingStreak':{const recent=s.scores.filter(g=>g.home===u.teamId||g.away===u.teamId).slice(-CAPTAIN.slump);return recent.length===CAPTAIN.slump&&recent.every(g=>g.home===u.teamId?g.hs<g.as:g.as<g.hs);}
  case 'stadiumFull':{const gate=s.gate?.[u.teamId],report=clubState(s,u.teamId).reports.at(-1),capacity=s.teams.find(t=>t.id===u.teamId)!.stadium.capacity;return gate?.games?gate.sellouts>0:!!report?.sellouts&&report.fans/report.homeGames>=capacity*.75;}
  case 'starUnhappy':return Object.values(s.players).some(p=>p.teamId===u.teamId&&p.scouting.current>=60&&s.moods?.of[p.id]?.edge!<0);
  case 'topOfTable':return s.history.at(-1)?.table[0]?.teamId===u.teamId;
  case 'bigFund':return u.fund>u.payrollBudget;
  default:return true;
 }
}
/** At most one optional card per phase; no modal and no extra probabilistic event calendar. */
export function checkClubEvent(s:LeagueState,date:string):void{
 const u=s.user;if(!clubContentEnabled()||!u||u.fired||s.year<u.firstTeamYear)return;
 const phase=phaseOf(s),tag=`${s.year}:${phase}:${date}`,book=u.clubEvents??={records:[]};
 if(book.checked===tag)return;book.checked=tag;
 if(book.pending&&(book.pending.year!==s.year||book.pending.phase!==phase)){
  book.records.push({...book.pending,expired:true});delete book.pending;
 }
 if(book.pending||book.records.some(r=>r.year===s.year&&r.phase===phase))return;
 const candidates=eventsFor(!!u.independent).filter(e=>(e.when==='any'||e.when===phase)&&!book.records.some(r=>r.year===s.year&&r.id===e.id)&&condition(s,e));
 if(!candidates.length)return;
 const event=candidates[Math.floor(hashUnit(`${s.seed}|club-content:board:${u.teamId}:${s.year}:${phase}`)*candidates.length)]!;
 book.pending={id:event.id,year:s.year,phase,date};
}
export function answerClubEvent(s:LeagueState,id:string,answer:0|1):void{
 const u=s.user,r=u?.clubEvents?.pending,e=BOARD_EVENTS.find(e=>e.id===id);
 if(!clubContentEnabled()||!u||!r||r.id!==id||r.year!==s.year||r.phase!==phaseOf(s)||!e||(answer!==0&&answer!==1)||u.independent&&e.owner)throw Error(k('port.content.operations.eventExpired'));
 const effects=e.options[answer].effects,cost=effects.gate&&effects.gate<0?contentMoney(-effects.gate):0;
 if(cost>profileUserSpendingCash(s))throw Error(k('port.content.campus.blockCash'));
 if(cost){if(!payProfileUserExpense(s,cost,'club-event',`event:${s.year}:${id}`))u.fund-=cost;u.ledger.push({year:s.year,label:e.text,amount:-cost});}
 const standing=clubStanding(s);
 setStanding(s,{board:standing.board===null?null:standing.board+(effects.board??0),fans:standing.fans+(effects.fans??0),industry:standing.industry+(effects.industry??0)});
 if(effects.goodwill){u.city??={goodwill:Math.min(100,30+5*(u.spending?.cityCount??0)),projects:[]};u.city.goodwill=Math.max(0,Math.min(100,u.city.goodwill+effects.goodwill));}
 if(effects.gate&&effects.gate>0)u.clubEvents!.ticket={year:s.year+(r.phase==='winter'?1:0),share:effects.gate};
 u.clubEvents!.records.push({...r,answer});delete u.clubEvents!.pending;
 (u.log??=[]).push({year:s.year,text:`${e.text} — ${e.options[answer].label}`});
}
export function validClubEvents(value:unknown):boolean{
 if(value===undefined)return true;const b=value as ClubEvents;
 const record=(r:ClubEventRecord)=>!!r&&BOARD_EVENTS.some(e=>e.id===r.id)&&Number.isInteger(r.year)&&['season','winter'].includes(r.phase)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&(r.answer===undefined||r.answer===0||r.answer===1)&&(r.expired===undefined||typeof r.expired==='boolean');
 return !!b&&Array.isArray(b.records)&&b.records.every(record)&&(b.pending===undefined||record(b.pending))&&(b.checked===undefined||typeof b.checked==='string')&&(b.ticket===undefined||!!b.ticket&&Number.isInteger(b.ticket.year)&&b.ticket.share===.06);
}
