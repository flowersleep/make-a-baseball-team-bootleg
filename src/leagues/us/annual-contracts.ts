/** US annual contract planning and explicit decisions. C1 prices are proposals, not consent.
 * Calendar deadlines, player acceptance and club tender policy belong to the calling workflow. */
import {ageIn} from '../../league/players';
import {validISODate} from './calendar';
import {MAJOR_MINIMUM_USD_2026,superTwoClass} from './contracts';
import {negotiationBase} from './economy';
import {initialVeteranYears} from './initial-contracts';
import {firstMinorContractTerm,fortyManMinorMinimum,validReturningMinorTerm} from './minor-contracts';
import {validatePersonnel,validateUSDContract,type USPersonnel,type USDContract} from './personnel';
import {missingServiceSeasons,serviceTotal,creditedUSServiceDays} from './service-history';
import type {USCareerYearRecords} from './annual-career';
import {USRuleError} from './types';

export interface USArbitrationYear {year:number;yearIndex:number;superTwo:boolean}
export interface USMinorContractTerm {
  /** Historical renewals have an evidenced year but no invented day/month. First signings use S15. */
  startYear:number;signedOn:string|null;first:boolean;seasons:1|2|6|7;creditedYears:number[];
}
export interface USAnnualCompensation {
  year:number;majorUSD:number;minorAnnualUSD:number;
  basis?:'CBA-VI(B)'|'B-pay-bootstrap-conservative';
  actualBaseballEarningsUSD?:number;salaryDeductionsRestoredUSD?:number;
  /** Actual amounts so far, not a forecast of unpaid fall/training compensation. */
  provisional?:boolean;
}
export interface USAnnualContractBook {
  version:1;
  /** Actual annual arbitration eligibility decisions, tracked as history is generated. */
  arbitration:Record<string,USArbitrationYear[]>;
  minorTerms:Record<string,USMinorContractTerm>;
  /** CBA-adjusted compensation facts; C2 historical zero-bonus contracts equal their base salary. */
  compensation:Record<string,USAnnualCompensation[]>;
  /** Idempotency key for applying one complete winter decision batch. */
  appliedYears:number[];
  /** Actual live-season development/retirement closes; prevents a second winter on replay. */
  closedSeasons?:number[];
}
export const emptyUSAnnualContractBook=():USAnnualContractBook=>({version:1,arbitration:{},minorTerms:{},compensation:{},appliedYears:[],closedSeasons:[]});
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function firstUSMinorTerm(birthday:string,signedOn:string):USMinorContractTerm {return {startYear:Number(signedOn.slice(0,4)),signedOn,first:true,seasons:firstMinorContractTerm(birthday,signedOn),creditedYears:[]};}
export function returningUSMinorTerm(signedOn:string,seasons:1|2,startYear=Number(signedOn.slice(0,4))):USMinorContractTerm {
  if(!validISODate(signedOn)||!validReturningMinorTerm(seasons)||!Number.isSafeInteger(startYear)||startYear<Number(signedOn.slice(0,4))||startYear>Number(signedOn.slice(0,4))+1)throw new USRuleError('contract');
  return {startYear,signedOn,first:false,seasons,creditedYears:[]};
}
export function validateUSAnnualContractBook(book:USAnnualContractBook):void {
  if(!book||book.version!==1||!book.arbitration||!book.minorTerms||!book.compensation||!Array.isArray(book.appliedYears)||book.appliedYears.some(y=>!Number.isSafeInteger(y))||new Set(book.appliedYears).size!==book.appliedYears.length)throw new USRuleError('contract');
  for(const rows of Object.values(book.arbitration)){
    if(!Array.isArray(rows)||new Set(rows.map(r=>r.year)).size!==rows.length||rows.some((r,i)=>!Number.isSafeInteger(r.year)||!integer(r.yearIndex)||r.yearIndex!==i||typeof r.superTwo!=='boolean'||i>0&&(r.year<=rows[i-1]!.year||r.superTwo!==rows[0]!.superTwo)))throw new USRuleError('contract');
  }
  for(const term of Object.values(book.minorTerms))if(!Number.isSafeInteger(term.startYear)||term.first&&term.signedOn===null||term.signedOn!==null&&(!validISODate(term.signedOn)||Number(term.signedOn.slice(0,4))>term.startYear||term.startYear-Number(term.signedOn.slice(0,4))>(term.first?0:1))||typeof term.first!=='boolean'||!(term.first?[6,7].includes(term.seasons):validReturningMinorTerm(term.seasons))||!Array.isArray(term.creditedYears)||new Set(term.creditedYears).size!==term.creditedYears.length||term.creditedYears.some(y=>!Number.isSafeInteger(y)||y<term.startYear)||term.creditedYears.length>term.seasons)throw new USRuleError('contract');
  for(const rows of Object.values(book.compensation))if(!Array.isArray(rows)||new Set(rows.map(r=>r.year)).size!==rows.length||rows.some(r=>!Number.isSafeInteger(r.year)||![r.majorUSD,r.minorAnnualUSD].every(n=>Number.isFinite(n)&&n>=0)||r.basis!==undefined&&!['CBA-VI(B)','B-pay-bootstrap-conservative'].includes(r.basis)||[r.actualBaseballEarningsUSD,r.salaryDeductionsRestoredUSD].some(n=>n!==undefined&&(!Number.isFinite(n)||n<0))||r.provisional!==undefined&&typeof r.provisional!=='boolean'))throw new USRuleError('contract');
  if(book.closedSeasons!==undefined&&(!Array.isArray(book.closedSeasons)||new Set(book.closedSeasons).size!==book.closedSeasons.length||book.closedSeasons.some(y=>!Number.isSafeInteger(y))))throw new USRuleError('contract');
}

/** Minor term credit and professional full seasons are deliberately different counters. */
export function creditUSMinorContractTerms(book:USAnnualContractBook,records:USCareerYearRecords):USAnnualContractBook {
  validateUSAnnualContractBook(book);const next=structuredClone(book);
  for(const [id,row] of Object.entries(records)){
    const term=next.minorTerms[id];
    if(!term||!row.minorContractSeason||term.creditedYears.includes(row.year))continue;
    if(row.year<term.startYear||term.creditedYears.length===term.seasons)throw new USRuleError('contract');
    term.creditedYears.push(row.year);term.creditedYears.sort((a,b)=>a-b);
  }
  validateUSAnnualContractBook(next);return next;
}

export type USAnnualContractStatus='signed'|'preArbitration'|'arbitration'|'majorFreeAgent'|'minorControlled'|'minorFreeAgent';
export interface USAnnualContractPlan {
  id:string;clubId:string;year:number;status:USAnnualContractStatus;
  totalServiceDays:number;estimatedService:boolean;
  /** C1/T1 price and term, before official salary-cut floors and negotiated clauses. */
  proposal?:{majorUSD:number;years:number;basis:'C1+T1'};
  arbitration?:USArbitrationYear;
  /** C4 approved: later eligible winters retain the last C1 percentage, not a made-up new rate. */
  arbitrationPriceCapped?:boolean;
  needs:('minorTerm'|'arbitrationPrice')[];
}
/** All eligible players participate in the same Super Two class, including players with an
 * existing future salary. An established arbitration right persists if later service is low. */
export function planUSAnnualContracts(personnel:USPersonnel,book:USAnnualContractBook,completedYear:number):USAnnualContractPlan[] {
  validatePersonnel(personnel);validateUSAnnualContractBook(book);
  if(!Number.isSafeInteger(completedYear)||book.appliedYears.includes(completedYear+1))throw new USRuleError('contract');
  const year=completedYear+1,owned=Object.values(personnel.rights).flat();
  const service=Object.fromEntries(owned.map(id=>{
    const career=personnel.careers[id]!,player=personnel.players[id]!;
    if(missingServiceSeasons(career.service,player.proSince,year).length||career.service.some(s=>s.year>completedYear))throw new USRuleError('contract');
    return [id,{id,totalDays:serviceTotal(career.service).total,lastSeasonDays:creditedUSServiceDays(career.service.find(s=>s.year===completedYear)!)}];
  }));
  const superTwo=superTwoClass(Object.values(service));
  return owned.map(id=>{
    const career=personnel.careers[id]!,player=personnel.players[id]!,contract=personnel.contracts[id]!,history=book.arbitration[id]??[];
    if(history.some(r=>r.year>=year))throw new USRuleError('contract');
    const total=serviceTotal(career.service),term=book.minorTerms[id];
    let status:USAnnualContractStatus;
    const needs:USAnnualContractPlan['needs']=[];
    let arbitration:USArbitrationYear|undefined;
    const eligible=total.total<6*172&&(total.total>=3*172||superTwo.has(id)||history.length>0);
    if(eligible&&contract.kind==='major')arbitration={year,yearIndex:history.length,superTwo:history[0]?.superTwo??superTwo.has(id)};
    if(contract.kind==='minor'){
      if(!term)needs.push('minorTerm');
      status=term&&term.creditedYears.length===term.seasons?'minorFreeAgent':contract.salaries.some(r=>r.year===year)?'signed':'minorControlled';
    }else status=contract.salaries.some(r=>r.year===year)?'signed':total.total>=6*172?'majorFreeAgent':eligible?'arbitration':'preArbitration';
    let proposal:USAnnualContractPlan['proposal'];
    let arbitrationPriceCapped=false;
    if(status==='preArbitration'||status==='arbitration'||status==='majorFreeAgent'){
      const lastIndex=arbitration?.superTwo?3:2,priceIndex=Math.min(arbitration?.yearIndex??0,lastIndex);
      arbitrationPriceCapped=!!arbitration&&arbitration.yearIndex>lastIndex;
      proposal={majorUSD:negotiationBase(player.scouting.current,status==='majorFreeAgent'?'freeAgent':status,priceIndex,arbitration?.superTwo??false),years:status==='majorFreeAgent'?initialVeteranYears(ageIn(player,year)):1,basis:'C1+T1'};
    }
    return {id,clubId:contract.clubId,year,status,totalServiceDays:total.total,estimatedService:total.estimated,needs,...(arbitration?{arbitration}:{}),...(arbitrationPriceCapped?{arbitrationPriceCapped:true}:{}),...(proposal?{proposal}:{})};
  });
}

/** VI(B) uses adjusted compensation including applicable bonuses/deferral, not merely the
 * salary field. Null explicitly means the player had no applicable contract that season. */
export interface USSalaryCutFacts {previousMajorUSD:number|null;twoYearsPriorMajorUSD:number|null;previousMinorUSD:number|null}
export function usReserveSalaryFloors(facts:USSalaryCutFacts):{majorUSD:number;minorAnnualUSD:number} {
  if(!facts||Object.values(facts).some(n=>n!==null&&(!Number.isFinite(n)||n<0))||!['previousMajorUSD','twoYearsPriorMajorUSD','previousMinorUSD'].every(k=>Object.hasOwn(facts,k)))throw new USRuleError('contract');
  return {majorUSD:Math.max(MAJOR_MINIMUM_USD_2026,Math.ceil((facts.previousMajorUSD??0)*0.8),Math.ceil((facts.twoYearsPriorMajorUSD??0)*0.7)),minorAnnualUSD:Math.ceil((facts.previousMinorUSD??0)*0.5)};
}

/** Reviewable C1 controlled-player proposal. A caller supplies the already-decided clauses;
 * this function neither invents a signing bonus nor treats the returned offer as accepted. */
export function proposeUSControlledRenewal(personnel:USPersonnel,plan:USAnnualContractPlan,salaryCut:USSalaryCutFacts,terms:Pick<USDContract,'signingBonusUSD'|'noTrade'|'waivedExpansionProtection'>):USDContract {
  if(!['preArbitration','arbitration'].includes(plan.status)||!plan.proposal||plan.needs.length)throw new USRuleError('contract');
  const prior=personnel.contracts[plan.id],career=personnel.careers[plan.id];
  if(!prior||!career||prior.clubId!==plan.clubId)throw new USRuleError('contract');
  const floors=usReserveSalaryFloors(salaryCut),last=[...prior.salaries].sort((a,b)=>b.year-a.year).find(r=>r.year<plan.year);
  const c:USDContract={clubId:plan.clubId,kind:'major',signedYear:plan.year,majorSalaryGuaranteed:false,...terms,salaries:[{year:plan.year,majorUSD:Math.max(plan.proposal.majorUSD,floors.majorUSD),minorWeeklyUSD:last?.minorWeeklyUSD??0,minorAnnualUSD:Math.max(fortyManMinorMinimum(plan.totalServiceDays>0,career.majorContractStartYears.some(y=>y<plan.year)),floors.minorAnnualUSD)}]};
  validateUSDContract(c);return c;
}

/** Explicitly accepted free-agent signing. The market must have resolved consent, salary,
 * club choice, bonus and calendar date before calling; the original player's abilities stay intact. */
export function signUSAnnualFreeAgent(personnel:USPersonnel,book:USAnnualContractBook,id:string,contract:USDContract,minorTerm?:USMinorContractTerm):{personnel:USPersonnel;book:USAnnualContractBook} {
  return signUSAnnualFreeAgents(personnel,book,[{id,contract,...(minorTerm?{minorTerm}:{})}]);
}
export interface USAnnualFreeAgentSigning {
  id:string;contract:USDContract;minorTerm?:USMinorContractTerm;continuousClubSince?:number;
  /** F1 history can explicitly preserve an already-outrighted major UPC outside the 40.
   * Ordinary newly signed major free agents are selected by default. */
  reserveSelection?:boolean;
}
/** One validation/copy for an entire historical winter or market round, avoiding O(players²)
 * whole-world clones when hundreds of old contracts expire together. */
export function signUSAnnualFreeAgents(personnel:USPersonnel,book:USAnnualContractBook,signings:readonly USAnnualFreeAgentSigning[]):{personnel:USPersonnel;book:USAnnualContractBook} {
  validatePersonnel(personnel);validateUSAnnualContractBook(book);
  if(new Set(signings.map(s=>s.id)).size!==signings.length)throw new USRuleError('contract');
  const next=structuredClone(personnel),nextBook=structuredClone(book);
  for(const {id,contract,minorTerm,continuousClubSince,reserveSelection=true} of signings){
  validateUSDContract(contract);
  const p=next.players[id],career=next.careers[id],club=contract.clubId;
  if(!p||!career||p.status!=='freeAgent'||p.teamId!==null||next.contracts[id]||!next.rights[club]||!next.reserve40[club]||typeof reserveSelection!=='boolean'||contract.salaries[0]!.year!==contract.signedYear||contract.kind==='major'&&reserveSelection&&next.reserve40[club]!.length===40||contract.kind==='minor'&&(!minorTerm||minorTerm.first)||contract.kind==='major'&&minorTerm||continuousClubSince!==undefined&&(!Number.isSafeInteger(continuousClubSince)||continuousClubSince>contract.signedYear))throw new USRuleError('contract');
  next.players[id]!.teamId=club;next.players[id]!.status='active';next.players[id]!.contract=null;
  next.rights[club]!.push(id);next.contracts[id]=structuredClone(contract);
  next.careers[id]!.continuousClubSince=continuousClubSince??contract.signedYear;
  if(contract.kind==='major'){
    const floor=fortyManMinorMinimum(serviceTotal(career.service).total>0,career.majorContractStartYears.some(y=>y<contract.signedYear));
    if(contract.salaries.some(r=>(r.minorAnnualUSD??0)<floor))throw new USRuleError('contract');
    if(reserveSelection)next.reserve40[club]!.push(id);
    next.careers[id]!.majorContractStartYears=[...new Set([...career.majorContractStartYears,contract.signedYear])].sort((a,b)=>a-b);
    if(!career.hasMajorExperience&&contract.salaries.length>1)next.careers[id]!.ppiPreDebutMultiYearMajor=true;
    delete nextBook.minorTerms[id];
  }else{
    // Minor CBA III(B)(2): returning US/Canada Minor UPCs, not first-year or Major UPCs.
    if(minorTerm!.startYear!==contract.signedYear||minorTerm!.creditedYears.length||contract.salaries.length!==minorTerm!.seasons||contract.salaries.some((r,i)=>r.year!==contract.signedYear+i||r.minorWeeklyUSD>8400)||contract.signingBonusUSD+(contract.minorTerminationGuaranteeUSD??0)>100000||contract.salaries.reduce((sum,r)=>sum+r.majorUSD,0)>4000000)throw new USRuleError('contract');
    nextBook.minorTerms[id]=structuredClone(minorTerm!);
  }
  }
  validatePersonnel(next);validateUSAnnualContractBook(nextBook);return {personnel:next,book:nextBook};
}

export type USAnnualContractDecision=
  |{id:string;action:'keep'}
  |{id:string;action:'freeAgency'}
  |{id:string;action:'nonTender'}
  |{id:string;action:'renew';contract:USDContract;salaryCut:USSalaryCutFacts}
  |{id:string;action:'continueMinor';salary:USDContract['salaries'][number]};

/** Eligibility projection only: six-year Major FAs have already left their
 * clubs at WS+1, before the full reviewed annual batch is committed. Restoring
 * their evidenced expiring UPC here must never change the live ownership book. */
export function usAnnualDecisionPersonnel(personnel:USPersonnel,earlyReleased:Record<string,USDContract>={}):USPersonnel {
 if(!Object.keys(earlyReleased).length)return personnel;
 const next=structuredClone(personnel);
 for(const [id,c] of Object.entries(earlyReleased)){
  validateUSDContract(c);const p=next.players[id];
  if(c.kind!=='major'||!p||p.status!=='freeAgent'||p.teamId!==null||next.contracts[id]||!next.rights[c.clubId]||next.rights[c.clubId]!.includes(id))throw new USRuleError('contract');
  p.status='active';p.teamId=c.clubId;next.contracts[id]=structuredClone(c);next.rights[c.clubId]!.push(id);
 }
 validatePersonnel(next);return next;
}

/** Commit a complete reviewed batch. All decisions are checked on a copy, so a bad contract
 * cannot partially remove players, consume an arbitration year, or overwrite another deal. */
export function applyUSAnnualContractDecisions(personnel:USPersonnel,book:USAnnualContractBook,completedYear:number,decisions:readonly USAnnualContractDecision[],earlyReleased:Record<string,USDContract>={}):{personnel:USPersonnel;book:USAnnualContractBook;freeAgents:string[]} {
  personnel=usAnnualDecisionPersonnel(personnel,earlyReleased);
  const plans=planUSAnnualContracts(personnel,book,completedYear),year=completedYear+1;
  const byId=new Map(decisions.map(d=>[d.id,d]));
  if(byId.size!==decisions.length||byId.size!==plans.length||plans.some(p=>!byId.has(p.id))||decisions.some(d=>!['keep','freeAgency','nonTender','renew','continueMinor'].includes(d.action)))throw new USRuleError('contract');
  const next=structuredClone(personnel),nextBook=structuredClone(book),freeAgents:string[]=[];
  for(const plan of plans){
    const d=byId.get(plan.id)!,current=next.contracts[plan.id]!,career=next.careers[plan.id]!;
    if(plan.needs.includes('minorTerm'))throw new USRuleError('contract');
    if(d.action==='keep'){
      if(plan.status!=='signed')throw new USRuleError('contract');
    }else if(d.action==='freeAgency'||d.action==='nonTender'){
      if(d.action==='freeAgency'&&!['majorFreeAgent','minorFreeAgent'].includes(plan.status)||d.action==='nonTender'&&!['preArbitration','arbitration'].includes(plan.status))throw new USRuleError('contract');
      next.rights[plan.clubId]=next.rights[plan.clubId]!.filter(id=>id!==plan.id);
      next.reserve40[plan.clubId]=next.reserve40[plan.clubId]!.filter(id=>id!==plan.id);
      next.players[plan.id]!.status='freeAgent';next.players[plan.id]!.teamId=null;next.players[plan.id]!.contract=null;
      delete next.contracts[plan.id];delete nextBook.minorTerms[plan.id];freeAgents.push(plan.id);
    }else if(d.action==='continueMinor'){
      if(plan.status!=='minorControlled'||d.salary.year!==year)throw new USRuleError('contract');
      const contract={...current,salaries:[...current.salaries,{...d.salary}]};validateUSDContract(contract);next.contracts[plan.id]=contract;
    }else if(d.action==='renew'){
      if(!['preArbitration','arbitration'].includes(plan.status))throw new USRuleError('contract');
      if(nextBook.compensation[plan.id]?.some(r=>(r.year===year-1||r.year===year-2)&&r.provisional))throw new USRuleError('contract');
      const c=d.contract,floor=usReserveSalaryFloors(d.salaryCut);
      validateUSDContract(c);
      if(c.kind!=='major'||c.clubId!==plan.clubId||c.signedYear!==year||!c.salaries.some(r=>r.year===year)||c.salaries.some(r=>r.year<year)||c.salaries[0]!.year!==year)throw new USRuleError('contract');
      const first=c.salaries.find(r=>r.year===year)!,minor=fortyManMinorMinimum(plan.totalServiceDays>0,career.majorContractStartYears.some(y=>y<year));
      if(first.majorUSD<floor.majorUSD||(first.minorAnnualUSD??0)<Math.max(minor,floor.minorAnnualUSD))throw new USRuleError('contract');
      next.contracts[plan.id]=structuredClone(c);
      career.majorContractStartYears=[...new Set([...career.majorContractStartYears,year])].sort((a,b)=>a-b);
    }
    if(plan.arbitration&&d.action!=='nonTender'&&d.action!=='freeAgency'){
      (nextBook.arbitration[plan.id]??=[]).push(plan.arbitration);
    }
  }
  nextBook.appliedYears.push(year);nextBook.appliedYears.sort((a,b)=>a-b);
  validatePersonnel(next);validateUSAnnualContractBook(nextBook);return {personnel:next,book:nextBook,freeAgents};
}
