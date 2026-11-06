/** H1: source-generated development entrants fill only actual vacancies. */
import type {Player} from '../../model/types';
import {currentValue,futureValue,isPitcher,starterValue} from '../../league/players';
import {INITIAL_ROSTER_TARGETS} from './economy';
import {developmentClass,US_LEVELS,type USOrganization} from './player-supply';
import {prepareHistoricalUSEntrant} from './entry-record';
import {USRuleError} from './types';
import {countUSHistoricalRoles,canCompleteUSHistoricalRoles} from './historical-roster-capacity';

/** R1 balanced supply without dismissing an incumbent merely because the source AI
 * changed his position. Pitcher/hitter balance below MLB is an AI preference, not a rule.
 */
export function historicalDevelopmentPool(seed:string,year:number,clubId:string){
 if(!seed||!clubId)throw new USRuleError('roster');
 // Draft Room IDs are ordinal within a class, not seed-derived. Organization
 // namespaces also let budget projections reuse this same pool without rerolling.
 return developmentClass(`${seed}|history-recruit|${clubId}`,year,0).map(p=>prepareHistoricalUSEntrant(seed,{...p,id:`${clubId}:${p.id}`},year));
}
export function selectHistoricalDevelopmentAdditions(owned:readonly Player[],source:ReturnType<typeof historicalDevelopmentPool>){
 if(owned.length>175||new Set(owned.map(p=>p.id)).size!==owned.length)throw new USRuleError('roster');
 if(!canCompleteUSHistoricalRoles(countUSHistoricalRoles(owned)))throw new USRuleError('roster');
 const count=175-owned.length;if(!count)return [];
 const existing=new Set(owned.map(p=>p.id)),pool=source.filter(row=>!existing.has(row.player.id));
 const ownedPitchers=owned.filter(isPitcher).length,ownedHitters=owned.length-ownedPitchers;
 const pitcherTarget=Math.max(ownedPitchers,Math.min(87,175-ownedHitters));
 // Two catchers per squad remain the preference. Where existing contracts fill
 // the organization, preserve at least MLB's two and one per minor affiliate.
 const existingCatchers=owned.filter(p=>!isPitcher(p)&&p.position==='C').length;
 const catcherNeed=Math.min(Math.max(0,12-existingCatchers),count-(pitcherTarget-ownedPitchers));
 if(existingCatchers+catcherNeed<7)throw new USRuleError('roster');
 const order=(a:typeof pool[number],b:typeof pool[number])=>futureValue(b.player)-futureValue(a.player)||a.player.id.localeCompare(b.player.id,'en');
 const chosen:typeof pool=[];pool.sort(order);
 const take=(test:(p:Player)=>boolean,n:number)=>{const found=pool.filter(x=>!chosen.includes(x)&&test(x.player)).slice(0,n);if(n<0||found.length!==n)throw new USRuleError('roster');chosen.push(...found)};
 take(isPitcher,pitcherTarget-ownedPitchers);take(p=>!isPitcher(p)&&p.position==='C',catcherNeed);take(p=>!isPitcher(p),count-chosen.length);
 return chosen;
}
export function historicalDevelopmentAdditions(seed:string,year:number,clubId:string,owned:readonly Player[]){
 if(!seed||!clubId||owned.length>175||new Set(owned.map(p=>p.id)).size!==owned.length)throw new USRuleError('roster');
 if(owned.length===175)return [];
 return selectHistoricalDevelopmentAdditions(owned,historicalDevelopmentPool(seed,year,clubId));
}

/** All owned players keep a place. Each affiliate gets at least five pitchers, nine
 * position players and a catcher, preferring two; only MLB has the official pitcher cap.
 * The source scouting/rotation preferences decide ordering, never hidden abilities.
 */
export function assignHistoricalOrganization(players:readonly Player[],majorEligible?:ReadonlySet<string>,fixedMajor?:readonly string[],sizes:Record<keyof USOrganization,number>=INITIAL_ROSTER_TARGETS):USOrganization {
 if(players.length!==175||new Set(players.map(p=>p.id)).size!==175)throw new USRuleError('roster');
 return assignUSOrganizationBySizes(players,majorEligible,fixedMajor,sizes);
}
/** Live A-fit can retain a genuine vacancy after a waiver loss. It still needs
 * legal active/affiliate rosters and never manufactures a replacement player. */
export function assignUSOrganizationBySizes(players:readonly Player[],majorEligible:ReadonlySet<string>|undefined,fixedMajor:readonly string[]|undefined,sizes:Record<keyof USOrganization,number>):USOrganization {
 if(players.length>175||new Set(players.map(p=>p.id)).size!==players.length||![26,28].includes(sizes.MLB)||US_LEVELS.some(l=>!Number.isSafeInteger(sizes[l])||sizes[l]<18)||US_LEVELS.reduce((n,l)=>n+sizes[l],0)!==players.length)throw new USRuleError('roster');
 const result={} as USOrganization;let pool=[...players];
 for(const [index,level] of US_LEVELS.entries()){
  if(level==='MLB'&&fixedMajor){
   if(fixedMajor.length!==sizes.MLB||new Set(fixedMajor).size!==sizes.MLB||fixedMajor.some(id=>!pool.some(p=>p.id===id)||majorEligible&&!majorEligible.has(id))||fixedMajor.filter(id=>isPitcher(pool.find(p=>p.id===id)!)).length>(sizes.MLB===28?14:13))throw new USRuleError('roster');
   result.MLB=[...fixedMajor];pool=pool.filter(p=>!fixedMajor.includes(p.id));continue;
  }
  const size=sizes[level],later=US_LEVELS.length-index-1;
  const eligible=level==='MLB'&&majorEligible?pool.filter(p=>majorEligible.has(p.id)):pool;
  const val=(p:Player)=>level==='Rookie'?futureValue(p):currentValue(p),order=(a:Player,b:Player)=>val(b)-val(a)||a.id.localeCompare(b.id,'en');
  const allPitchers=pool.filter(isPitcher).length,allHitters=pool.length-allPitchers;
  const minimum=Math.max(5,size-(allHitters-9*later)),maximum=Math.min(level==='MLB'?(sizes.MLB===28?14:13):size-9,allPitchers-5*later);
  const n=Math.max(minimum,Math.min(Math.floor(size/2),maximum));
  const pitchers=eligible.filter(isPitcher).sort(order),hitters=eligible.filter(p=>!isPitcher(p)).sort(order);
  const catcherCount=pool.filter(p=>!isPitcher(p)&&p.position==='C').length;
  const reservePerAffiliate=catcherCount>=2*(later+1)?2:1;
  const catcherAllowance=catcherCount-reservePerAffiliate*later;
  const catcherTarget=Math.min(2,catcherAllowance);
  if(minimum>maximum||pitchers.length<n||hitters.length<size-n||catcherAllowance<(level==='MLB'?2:1))throw Object.assign(new USRuleError('roster'),{details:{clubId:players[0]?.teamId,level,remaining:pool.length,pitchers:allPitchers,hitters:allHitters,catchers:catcherCount,minimum,maximum,catcherAllowance}});
  const rotation=[...pitchers].sort((a,b)=>Number(b.role==='SP')-Number(a.role==='SP')||starterValue(b.scouting.tools)-starterValue(a.scouting.tools)||order(a,b)).slice(0,5);
  const catchers=hitters.filter(p=>p.position==='C').slice(0,catcherTarget);if(catchers.length!==catcherTarget)throw new USRuleError('roster');
  const selected=[...rotation,...pitchers.filter(p=>!rotation.includes(p)).slice(0,n-5),...catchers];let selectedCatchers=catcherTarget;
  for(const p of hitters){if(selected.length===size)break;if(selected.includes(p)||p.position==='C'&&selectedCatchers>=catcherAllowance)continue;selected.push(p);if(p.position==='C')selectedCatchers++}
  if(selected.length!==size)throw new USRuleError('roster');
  result[level]=selected.map(p=>p.id);pool=pool.filter(p=>!selected.includes(p));
 }
 return result;
}
