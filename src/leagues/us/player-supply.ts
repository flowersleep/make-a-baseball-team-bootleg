import { generateDraftPool, rng } from '../../draftroom';
import { fromDraftProspect, placeClass } from '../../model/player';
import type { Player } from '../../model/types';
import { currentValue, futureValue, isPitcher, shiftProspect, starterValue } from '../../league/players';
import { INITIAL_ROSTER_TARGETS } from './economy';
import { MINOR_LEVELS, USRuleError, type MinorLevel } from './types';

export type USLevel = 'MLB' | MinorLevel;
export type USOrganization = Record<USLevel,string[]>;
export const US_LEVELS:USLevel[] = ['MLB',...MINOR_LEVELS];

/** Original Draft Room ability, personality, pitch and position generation, without global KBO era rules.
 * Identity is deliberately left to an explicit identity adapter, never assigned an invented nationality here. */
export function developmentClass(seed:string,year:number,batch:number):Player[] {
  if(!seed||!Number.isSafeInteger(year)||!Number.isSafeInteger(batch)||batch<0)throw new USRuleError('roster');
  const key=`${seed}|us-development|${year}|${batch}`;
  const pool=generateDraftPool(key);
  return placeClass(pool.players.map(source=>{
    const prospect={...shiftProspect(source,year-2026),id:`us${batch}-${source.id}`};
    const p=fromDraftProspect(prospect,year,key);
    p.status='freeAgent';
    // KBO service/military fields exist solely for compatibility with the source's ability routines.
    // US roster and contract code never reads them.
    p.service={creditedSeasons:0,carriedDays:0,military:'exempt'};
    return p;
  }),key);
}

/** Source selection principles: five starters, balanced pitcher/hitter count, two catchers, public grades.
 * Only the MLB limit of 13 pitchers is a rule. Lower-level half-and-half is a management preference. */
export function chooseSquad(pool:readonly Player[],size:number,youth=false):string[] {
  if(!Number.isSafeInteger(size)||size<18||pool.length<size||new Set(pool.map(p=>p.id)).size!==pool.length)throw new USRuleError('roster');
  const value=(p:Player)=>youth?futureValue(p):currentValue(p);
  const order=(a:Player,b:Player)=>value(b)-value(a)||a.id.localeCompare(b.id,'en');
  const pitchers=pool.filter(isPitcher).sort(order),hitters=pool.filter(p=>!isPitcher(p)).sort(order);
  const n=Math.floor(size/2);
  if(pitchers.length<n||hitters.length<size-n||hitters.filter(p=>p.position==='C').length<2)throw new USRuleError('roster');
  const rotation=[...pitchers].sort((a,b)=>Number(b.role==='SP')-Number(a.role==='SP')||starterValue(b.scouting.tools)-starterValue(a.scouting.tools)||order(a,b)).slice(0,5);
  const chosen=[...rotation,...pitchers.filter(p=>!rotation.includes(p)).slice(0,n-5),...hitters.filter(p=>p.position==='C').slice(0,2)];
  for(const p of hitters)if(chosen.length<size&&!chosen.includes(p))chosen.push(p);
  return chosen.map(p=>p.id);
}

/** Fill levels top-down from public scouting. A shortage is returned to the supply pipeline, never a fake player. */
export function assignOrganization(players:readonly Player[],majorEligible?:ReadonlySet<string>):USOrganization {
  const result={} as USOrganization;
  let pool=[...players];
  for(const level of US_LEVELS){
    // Reserve two catchers for every later affiliate; surplus catchers may fill ordinary hitter slots.
    const catcherCount=pool.filter(p=>!isPitcher(p)&&p.position==='C').length;
    const catcherAllowance=catcherCount-2*(US_LEVELS.length-US_LEVELS.indexOf(level)-1);
    const eligible=level==='MLB'&&majorEligible?pool.filter(p=>majorEligible.has(p.id)):pool;
    const catchers=eligible.filter(p=>!isPitcher(p)&&p.position==='C').sort((a,b)=>currentValue(b)-currentValue(a)||a.id.localeCompare(b.id,'en')).slice(0,Math.max(0,catcherAllowance));
    const candidates=eligible.filter(p=>p.position!=='C'||catchers.includes(p));
    const ids=chooseSquad(candidates,INITIAL_ROSTER_TARGETS[level],level==='Rookie');
    result[level]=ids;
    const selected=new Set(ids);pool=pool.filter(p=>!selected.has(p.id));
  }
  return result;
}

/** R1 preserves every acquired player and supplies the exact remaining roles needed by six viable squads. */
export function selectOrganizationAdditions(owned:readonly Player[],freeAgents:readonly Player[]):Player[] {
  const size=Object.values(INITIAL_ROSTER_TARGETS).reduce((a,b)=>a+b,0);
  const pitcherTarget=Object.values(INITIAL_ROSTER_TARGETS).reduce((a,b)=>a+Math.floor(b/2),0);
  const pitchers=owned.filter(isPitcher).length,hitters=owned.length-pitchers,catchers=owned.filter(p=>!isPitcher(p)&&p.position==='C').length;
  if(owned.length>size||pitchers>pitcherTarget||hitters>size-pitcherTarget||new Set([...owned,...freeAgents].map(p=>p.id)).size!==owned.length+freeAgents.length)throw new USRuleError('roster');
  const order=(a:Player,b:Player)=>futureValue(b)-futureValue(a)||a.id.localeCompare(b.id,'en');
  const pool=[...freeAgents].sort(order),chosen:Player[]=[];
  const take=(predicate:(p:Player)=>boolean,count:number)=>{
    const available=pool.filter(p=>predicate(p)&&!chosen.includes(p)).slice(0,count);
    if(count<0||available.length!==count)throw new USRuleError('roster');
    chosen.push(...available);
  };
  take(isPitcher,pitcherTarget-pitchers);
  const hitterNeed=size-pitcherTarget-hitters,catcherNeed=Math.max(0,US_LEVELS.length*2-catchers);
  if(catcherNeed>hitterNeed)throw new USRuleError('roster');
  take(p=>!isPitcher(p)&&p.position==='C',catcherNeed);
  take(p=>!isPitcher(p),hitterNeed-catcherNeed);
  return chosen;
}

/** Select the approved R1 additions from the original generated pool. The caller owns unused free agents. */
export function selectDevelopmentAdditions(pool:readonly Player[],count:number,seed:string):Player[] {
  if(!Number.isSafeInteger(count)||count<0||pool.length<count)throw new USRuleError('roster');
  const r=rng(seed+'|development-order');
  const candidates=pool.map(p=>({p,tie:r()})).sort((a,b)=>futureValue(b.p)-futureValue(a.p)||a.tie-b.tie);
  return candidates.slice(0,count).map(x=>x.p);
}
