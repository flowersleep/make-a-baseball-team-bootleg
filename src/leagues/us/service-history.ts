import { USRuleError } from './types';
import type { SeasonRecord } from '../../model/types';
/** The user approved the source bootstrap's rank-based estimates in 172-day US units. */
export interface USServiceSeason {
 year:number; days:number; basis:'recorded'|'bootstrapEstimate';
 /** Additional contractual credit only. Never a game, active day or payroll day. */
 awardCredit?:{rule:'CBA-Attachment53';days:number;rank:1|2;league:'A'|'B'};
}
export function creditedUSServiceDays(row:USServiceSeason):number {
 const a=row.awardCredit;
 if(a&&(row.basis!=='recorded'||a.rule!=='CBA-Attachment53'||!Number.isSafeInteger(a.days)||a.days!==172-Math.min(172,row.days)||![1,2].includes(a.rank)||!['A','B'].includes(a.league)))throw new USRuleError('contract');
 return Math.min(172,row.days)+(a?.days??0);
}
export function bootstrapServiceDays(publicRank:number):number {
  if(!Number.isSafeInteger(publicRank)||publicRank<1)throw new USRuleError('contract');
  return publicRank<=20?172:publicRank<=30?70:0;
}
export function serviceTotal(history:readonly USServiceSeason[]) {
  if(new Set(history.map(h=>h.year)).size!==history.length||history.some(h=>!Number.isSafeInteger(h.year)||!Number.isSafeInteger(h.days)||h.days<0||!['recorded','bootstrapEstimate'].includes(h.basis)))throw new USRuleError('contract');
  return {total:history.reduce((s,h)=>s+creditedUSServiceDays(h),0),estimated:history.some(h=>h.basis==='bootstrapEstimate'&&h.days>0)};
}
/** Missing seasons stay explicit; they are not silently read as zero or converted from KBO FA years. */
export function missingServiceSeasons(history:readonly USServiceSeason[],professionalSince:number,beforeYear:number) {
  if(!Number.isSafeInteger(professionalSince)||!Number.isSafeInteger(beforeYear)||beforeYear<professionalSince||beforeYear-professionalSince>100)throw new USRuleError('contract');
  const recorded=new Set(history.map(h=>h.year));
  return Array.from({length:beforeYear-professionalSince},(_,i)=>professionalSince+i).filter(y=>!recorded.has(y));
}

/** Trade splits in one season are summed before capping. Minor-league lines never become major service.
 * A recorded zero is evidence; an absent row is not. The caller must supply explicit zeros for known inactive years. */
export function recordedCareerService(career:readonly Pick<SeasonRecord,'year'|'days'|'level'>[]):USServiceSeason[] {
  const years=new Map<number,number>();
  for(const row of career){
    if(!Number.isSafeInteger(row.year)||!Number.isSafeInteger(row.days)||row.days<0)throw new USRuleError('contract');
    if(!row.level)years.set(row.year,(years.get(row.year)??0)+row.days);
  }
  return [...years].sort(([a],[b])=>a-b).map(([year,days])=>({year,days:Math.min(172,days),basis:'recorded'}));
}

/** Capture the rank at each bootstrap season, not the player's current rank retroactively. */
export function captureBootstrapSeason(year:number,rankedIds:readonly string[],history:Record<string,USServiceSeason[]>):void {
  if(!Number.isSafeInteger(year)||new Set(rankedIds).size!==rankedIds.length||rankedIds.some(id=>!id||history[id]?.some(h=>h.year===year)))throw new USRuleError('contract');
  for(const [i,id] of rankedIds.entries())(history[id]??=[]).push({year,days:bootstrapServiceDays(i+1),basis:'bootstrapEstimate'});
}

/** Recorded evidence replaces an estimate only for the same year. Missing years remain visible to validation. */
export function reconcileServiceHistory(estimated:readonly USServiceSeason[],recorded:readonly USServiceSeason[]):USServiceSeason[] {
  serviceTotal(estimated);serviceTotal(recorded);
  if(estimated.some(h=>h.basis!=='bootstrapEstimate')||recorded.some(h=>h.basis!=='recorded'))throw new USRuleError('contract');
  const years=new Map(estimated.map(h=>[h.year,{...h}]));
  for(const h of recorded)years.set(h.year,{...h,days:Math.min(172,h.days)});
  return [...years.values()].sort((a,b)=>a.year-b.year);
}
