import { rng } from '../../draftroom';
import { keepValue } from '../../league/players';
import { serviceTotal } from './service-history';
import { US_RULES } from './rules';
import { USRuleError } from './types';
import { validatePersonnel,selectedMajorContract,type USPersonnel } from './personnel';
import { automaticExemption,mandatoryProtection,expansionDraft,protect,pickProblem,selectExpansion,type ExpansionCandidate,type ExpansionDraft } from './expansion';

export type ExpansionOrderChoice='first'|'secondAndThird';
export interface USExpansionSession {
  seed:string;year:number;draft:ExpansionDraft;coinWinner:string;
  orderChoice:ExpansionOrderChoice|null;
  /** Original clubs and rights at the protection deadline remain available after a transfer. */
  candidates:ExpansionCandidate[];
}
export function startExpansionSession(seed:string,year:number,s:USPersonnel,existing:string[],expansion:[string,string]):USExpansionSession {
  validatePersonnel(s);
  const draft=expansionDraft(existing,expansion);
  // Approved founding-year amateur signings survive the winter expansion draft.
  // Their 35 acquired players still need actual ownership/40-man room.
  if(!seed||!Number.isSafeInteger(year)||existing.some(id=>!s.rights[id])||expansion.some(id=>!s.rights[id]||s.rights[id]!.length+35>175||s.reserve40[id]!.length+35>40))throw new USRuleError('draftState');
  const candidates=existing.flatMap(clubId=>s.rights[clubId]!.map(id=>{
    const career=s.careers[id]!,contract=s.contracts[id]!;
    if(career.continuousClubSince>year||!career.professionalExperienceSeasons||career.professionalExperienceSeasons.some(y=>y>=year)||career.service.some(h=>h.year>=year))throw new USRuleError('contract');
    return {id,clubId,signedAge:career.signedAge,professionalSeasons:career.professionalExperienceSeasons.length,hasMajorExperience:career.hasMajorExperience,majorServiceDays:serviceTotal(career.service).total,sameClubYears:year-career.continuousClubSince,noTrade:contract.noTrade,waivedProtection:contract.waivedExpansionProtection,freeAgent:!contract.salaries.some(row=>row.year===year)};
  }));
  return {seed,year,draft,coinWinner:expansion[Math.floor(rng(seed+'|us-expansion-coin')()*2)]!,orderChoice:null,candidates};
}
export function chooseExpansionOrder(session:USExpansionSession,club:string,choice:ExpansionOrderChoice):USExpansionSession {
  if(session.orderChoice!==null||session.draft.picks.length||club!==session.coinWinner||!['first','secondAndThird'].includes(choice))throw new USRuleError('draftState');
  return {...session,orderChoice:choice};
}
/** 1997 order adapted only to the approved 15/15/5 quotas: A,B,B,A,B,A..., then B,A in later rounds. */
export function expansionOrder(session:USExpansionSession,round:0|1|2):string[] {
  if(!session.orderChoice||![0,1,2].includes(round))throw new USRuleError('draftState');
  const other=session.draft.expansion.find(id=>id!==session.coinWinner)!;
  const first=session.orderChoice==='first'?session.coinWinner:other;
  const second=session.draft.expansion.find(id=>id!==first)!;
  const count=US_RULES.expansion.perClub[round]*2;
  return Array.from({length:count},(_,i)=>round===0?(i===0?first:i===1||i%2===0?second:first):i%2===0?second:first);
}
export function nextExpansionClub(session:USExpansionSession):string|null {
  if(session.draft.phase!=='picking')return null;
  const round=session.draft.round;
  return expansionOrder(session,round)[session.draft.picks.filter(p=>p.round===round).length]??null;
}
/** CPU protection reads the same public keep-value used by the source. Hidden ratings never enter a decision. */
export function automaticProtection(session:USExpansionSession,s:USPersonnel):USExpansionSession {
  if(session.draft.phase!=='protection'||!session.orderChoice)throw new USRuleError('draftState');
  let draft=session.draft;
  const selected=new Set(draft.picks.map(p=>p.playerId));
  for(const club of draft.existing){
    const pool=session.candidates.filter(p=>p.clubId===club&&!p.freeAgent&&!selected.has(p.id));
    const ids=new Set([...(draft.protection[club]??[]),...pool.filter(mandatoryProtection).map(p=>p.id)]);
    const maximum=US_RULES.expansion.protection[draft.round];
    if(ids.size>maximum)throw new USRuleError('draftProtection');
    const eligible=pool.filter(p=>!automaticExemption(p)).sort((a,b)=>keepValue(s.players[b.id]!,session.year)-keepValue(s.players[a.id]!,session.year)||a.id.localeCompare(b.id,'en'));
    for(const p of eligible)if(ids.size<maximum)ids.add(p.id);
    draft=protect(draft,session.candidates,club,[...ids]);
  }
  return {...session,draft};
}
export function availableExpansionPlayers(session:USExpansionSession):ExpansionCandidate[] {
  const club=nextExpansionClub(session);return club?session.candidates.filter(p=>!pickProblem(session.draft,p,club)):[];
}
/** Commit a pick and its contract/ownership/reserve-list transfer together. The old core's KRW deal is discarded. */
export function commitExpansionPick(session:USExpansionSession,s:USPersonnel,club:string,id:string):{session:USExpansionSession;personnel:USPersonnel} {
  if(nextExpansionClub(session)!==club)throw new USRuleError('draftPick');
  validatePersonnel(s);
  const draft=selectExpansion(session.draft,session.candidates,id,club),candidate=session.candidates.find(p=>p.id===id)!;
  const from=candidate.clubId,player=s.players[id]!,contract=s.contracts[id]!,career=s.careers[id]!;
  if(!s.rights[from]?.includes(id)||player.teamId!==from||s.reserve40[club]!.length>=40)throw new USRuleError('roster');
  const selected=selectedMajorContract(contract,career,session.year);
  const personnel:USPersonnel={...s,
    players:{...s.players,[id]:{...player,teamId:club,contract:null}},
    contracts:{...s.contracts,[id]:{...selected.contract,clubId:club}},
    careers:{...s.careers,[id]:{...selected.career,continuousClubSince:session.year}},
    rights:{...s.rights,[from]:s.rights[from]!.filter(x=>x!==id),[club]:[...s.rights[club]!,id]},
    reserve40:{...s.reserve40,[from]:s.reserve40[from]!.filter(x=>x!==id),[club]:[...s.reserve40[club]!,id]},
  };
  validatePersonnel(personnel);
  return {session:{...session,draft},personnel};
}
