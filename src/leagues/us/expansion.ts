import { US_RULES } from './rules';
import { USRuleError } from './types';

export interface ExpansionCandidate {
  id: string; clubId: string;
  signedAge: number; professionalSeasons: number; hasMajorExperience: boolean;
  majorServiceDays: number; sameClubYears: number;
  noTrade: boolean; waivedProtection: boolean;
  /** Free agents are not under their former club's expansion rights. */
  freeAgent: boolean;
}
export interface ExpansionPick { round: number; clubId: string; playerId: string; from: string }
export interface ExpansionDraft {
  existing: string[]; expansion: [string,string];
  round: 0|1|2; phase: 'protection'|'picking'|'complete';
  protection: Record<string,string[]>; submitted: string[];
  picks: ExpansionPick[];
}

export function automaticExemption(p: ExpansionCandidate): boolean {
  return !p.hasMajorExperience && p.professionalSeasons < (p.signedAge <= 18 ? 4 : 3);
}
export function mandatoryProtection(p: ExpansionCandidate): boolean {
  return !p.waivedProtection && (p.noTrade || (p.majorServiceDays >= 10*172 && p.sameClubYears>=5));
}
export function expansionDraft(existing: string[], expansion: [string,string]): ExpansionDraft {
  if(existing.length!==30 || new Set([...existing,...expansion]).size!==32 || [...existing,...expansion].some(x=>!x)) throw new USRuleError('clubs');
  return { existing:[...existing], expansion:[...expansion], round:0, phase:'protection', protection:{}, submitted:[], picks:[] };
}

/** Apply a complete protection list atomically. Earlier protections cannot be removed. */
export function protect(draft: ExpansionDraft, candidates: readonly ExpansionCandidate[], club: string, ids: readonly string[]): ExpansionDraft {
  if(draft.phase!=='protection'||!draft.existing.includes(club))throw new USRuleError('draftState');
  const selected=new Set(draft.picks.map(p=>p.playerId));
  const owned=candidates.filter(p=>p.clubId===club&&!p.freeAgent&&!selected.has(p.id));
  if(new Set(candidates.map(p=>p.id)).size!==candidates.length || new Set(ids).size!==ids.length || ids.length>US_RULES.expansion.protection[draft.round] || ids.some(id=>!owned.some(p=>p.id===id)) || (draft.protection[club]??[]).some(id=>!ids.includes(id)) || owned.some(p=>mandatoryProtection(p)&&!ids.includes(p.id))) throw new USRuleError('draftProtection');
  const submitted=[...new Set([...draft.submitted,club])];
  return {...draft,protection:{...draft.protection,[club]:[...ids]},submitted,phase:submitted.length===30?'picking':'protection'};
}

export function pickProblem(draft: ExpansionDraft, candidate: ExpansionCandidate, club: string): boolean {
  return draft.phase!=='picking' || !draft.expansion.includes(club) || !draft.existing.includes(candidate.clubId) || candidate.freeAgent || automaticExemption(candidate) || mandatoryProtection(candidate) || !!draft.protection[candidate.clubId]?.includes(candidate.id) || draft.picks.some(p=>p.playerId===candidate.id) || draft.picks.some(p=>p.round===draft.round&&p.from===candidate.clubId) || draft.picks.filter(p=>p.round===draft.round&&p.clubId===club).length>=US_RULES.expansion.perClub[draft.round];
}

/** Caller supplies the resolved draft turn; this module enforces rights, quotas and round transitions. */
export function selectExpansion(draft: ExpansionDraft, pool: readonly ExpansionCandidate[], id: string, club: string): ExpansionDraft {
  const p=pool.find(p=>p.id===id);
  if(!p||pickProblem(draft,p,club))throw new USRuleError('draftPick');
  const picks=[...draft.picks,{round:draft.round,clubId:club,playerId:id,from:p.clubId}];
  const roundDone=picks.filter(p=>p.round===draft.round).length===US_RULES.expansion.perClub[draft.round]*2;
  if(!roundDone)return {...draft,picks};
  if(draft.round===2)return {...draft,picks,phase:'complete'};
  return {...draft,picks,round:(draft.round+1) as 1|2,phase:'protection',submitted:[]};
}
