import type { Player } from '../../model/types';
import { currentValue,futureValue,isPitcher,starterValue } from '../../league/players';
import { validatePersonnel,validateUSDContract,selectedMajorContract,type USPersonnel,type USDContract,type USProfessionalRecord } from './personnel';
import { applyUSIdentity,type USIdentity } from './identity';
import { type USOrganization } from './player-supply';
import {assignHistoricalOrganization} from './historical-supply';
import type { USExpansionSession } from './expansion-session';
import { USRuleError } from './types';

export interface DevelopmentSigning {
  player:Player;identity:USIdentity;career:USProfessionalRecord;
  /** The caller supplies researched/approved contract terms; this module never converts KRW into USD. */
  contract:Omit<USDContract,'clubId'>;
}
/** Add only five to a full expansion class. A pathological draft needs explicit roster transactions, not hidden releases. */
function openingReserve(s:USPersonnel,club:string):string[] {
  const required=s.reserve40[club]!,owned=s.rights[club]!.map(id=>s.players[id]!);
  const ordered=[...owned].sort((a,b)=>currentValue(b)-currentValue(a)||a.id.localeCompare(b.id,'en'));
  const ids=new Set(required);
  const take=(predicate:(p:Player)=>boolean,minimum:number)=>{
    for(const p of ordered){
      if([...ids].filter(id=>predicate(s.players[id]!)).length>=minimum)break;
      if(predicate(p)&&ids.size<40)ids.add(p.id);
    }
    if([...ids].filter(id=>predicate(s.players[id]!)).length<minimum)throw new USRuleError('roster');
  };
  take(p=>!isPitcher(p)&&p.position==='C',1);
  take(isPitcher,5);take(p=>!isPitcher(p),13);
  // Two catchers and thirteen pitchers are preferences. Preserve legal incumbents
  // after aging/position changes instead of silently releasing or converting them.
  for(const [predicate,target] of [[(p:Player)=>!isPitcher(p)&&p.position==='C',2],[isPitcher,13]] as const)
    for(const p of ordered)if(ids.size<40&&predicate(p)&&[...ids].filter(id=>predicate(s.players[id]!)).length<target)ids.add(p.id);
  for(const p of ordered)if(ids.size<40)ids.add(p.id);
  return [...ids];
}
/** Exact vacancies only. Balance and extra catchers are preferences, with enough
 * pitchers/hitters/catchers retained to run all six existing source lineups. */
export function selectUSExpansionAdditions(owned:readonly Player[],pool:readonly Player[]):Player[] {
 const missing=175-owned.length,pitchers=owned.filter(isPitcher).length,catchers=owned.filter(p=>!isPitcher(p)&&p.position==='C').length;
 if(missing<0||new Set([...owned,...pool].map(p=>p.id)).size!==owned.length+pool.length)throw new USRuleError('roster');
 const minimumCatchers=Math.max(0,6-catchers),pitcherCount=Math.min(Math.max(0,87-pitchers),missing-minimumCatchers),hitterCount=missing-pitcherCount;
 if(pitcherCount<0||pitchers+pitcherCount<30||175-pitchers-pitcherCount<54)throw new USRuleError('roster');
 const ordered=[...pool].sort((a,b)=>futureValue(b)-futureValue(a)||a.id.localeCompare(b.id,'en')),selected:Player[]=[];
 const take=(test:(p:Player)=>boolean,n:number)=>{const chosen=ordered.filter(p=>!selected.includes(p)&&test(p)).slice(0,n);if(n<0||chosen.length!==n)throw new USRuleError('roster');selected.push(...chosen)};
 const catcherCount=Math.min(Math.max(0,12-catchers),hitterCount);
 take(isPitcher,pitcherCount);take(p=>!isPitcher(p)&&p.position==='C',catcherCount);take(p=>!isPitcher(p),hitterCount-catcherCount);return selected;
}
export function chooseUSMajorOpeningRoster(s:USPersonnel,club:string,activeSize:26|28=26):string[]{
 const pool=s.reserve40[club]!.map(id=>s.players[id]!),order=(a:Player,b:Player)=>currentValue(b)-currentValue(a)||a.id.localeCompare(b.id,'en');
 const pitchers=pool.filter(isPitcher).sort(order),hitters=pool.filter(p=>!isPitcher(p)).sort(order),count=Math.min(activeSize===28?14:13,pitchers.length);
 const catcherAllowance=s.rights[club]!.filter(id=>!isPitcher(s.players[id]!)&&s.players[id]!.position==='C').length-5;
 const catchers=hitters.filter(p=>p.position==='C').slice(0,Math.min(2,catcherAllowance));
 if(count<5||hitters.length<activeSize-count||catchers.length<1)throw new USRuleError('roster');
 const rotation=[...pitchers].sort((a,b)=>Number(b.role==='SP')-Number(a.role==='SP')||starterValue(b.scouting.tools)-starterValue(a.scouting.tools)||order(a,b)).slice(0,5);
 const chosen=[...rotation,...pitchers.filter(p=>!rotation.includes(p)).slice(0,count-5),...catchers];let catcherCount=catchers.length;
 for(const p of hitters){if(chosen.length===activeSize)break;if(chosen.includes(p)||p.position==='C'&&catcherCount>=catcherAllowance)continue;chosen.push(p);if(p.position==='C')catcherCount++;}
 if(chosen.length!==activeSize)throw new USRuleError('roster');return chosen.map(p=>p.id);
}
/** Atomic R1 close: preserve first-summer signings and all 35 expansion acquisitions;
 * fill only each club's remaining vacancies to175, across all six levels. */
export function finishExpansionRosters(session:USExpansionSession,original:USPersonnel,supply:readonly DevelopmentSigning[]):{personnel:USPersonnel;organizations:Record<string,USOrganization>;unused:string[]} {
  if(session.draft.phase!=='complete'||session.draft.picks.length!==70||session.draft.expansion.some(club=>session.draft.picks.filter(p=>p.clubId===club).length!==35)||session.draft.picks.some(p=>!original.rights[p.clubId]?.includes(p.playerId)))throw new USRuleError('draftState');
  validatePersonnel(original);
  if(new Set(supply.map(row=>row.player.id)).size!==supply.length||supply.some(row=>original.players[row.player.id]||row.player.teamId||row.player.status!=='freeAgent'))throw new USRuleError('roster');
  const s:USPersonnel={...original,players:{...original.players},identities:{...original.identities},careers:{...original.careers},contracts:{...original.contracts},rights:{...original.rights},reserve40:{...original.reserve40}};
  const available=new Map(supply.map(row=>[row.player.id,row])),organizations:Record<string,USOrganization>={};
  // Club order is fixed by the saved session; reloads never reshuffle the free-agent pool.
  for(const club of [...session.draft.expansion,...session.draft.existing]){
    const owned=s.rights[club]!.map(id=>s.players[id]!);
    const additions=selectUSExpansionAdditions(owned,[...available.values()].map(row=>row.player));
    for(const source of additions){
      const row=available.get(source.id)!;
      const contract={...row.contract,clubId:club};
      validateUSDContract(contract);
      if(!contract.salaries.some(salary=>salary.year===session.year))throw new USRuleError('contract');
      const player=structuredClone(source);applyUSIdentity(player,row.identity);
      player.status='active';player.teamId=club;player.contract=null;
      s.players[player.id]=player;s.identities[player.id]=row.identity;s.careers[player.id]=row.career;s.contracts[player.id]=contract;
      available.delete(player.id);
    }
    s.rights[club]=[...s.rights[club]!,...additions.map(p=>p.id)];
    s.reserve40[club]=openingReserve(s,club);
    for(const id of s.reserve40[club]!){const selected=selectedMajorContract(s.contracts[id]!,s.careers[id]!,session.year);s.contracts[id]=selected.contract;s.careers[id]=selected.career;}
    organizations[club]=assignHistoricalOrganization(s.rights[club]!.map(id=>s.players[id]!),new Set(s.reserve40[club]),chooseUSMajorOpeningRoster(s,club));
  }
  validatePersonnel(s);
  return {personnel:s,organizations,unused:[...available.keys()]};
}
