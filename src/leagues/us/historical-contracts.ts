/** C2 historical policy explicitly approved 2026-10-28: source automatic renewal, C1/T1
 * dollars, official salary-cut floors, no signing bonus or negotiated no-trade clause.
 * This policy does not run the interactive player's competitive FA market. */
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {fortyManMinorMinimum} from './minor-contracts';
import {serviceTotal} from './service-history';
import type {USPersonnel,USDContract} from './personnel';
import {validatePersonnel} from './personnel';
import {applyUSAnnualContractDecisions,planUSAnnualContracts,proposeUSControlledRenewal,signUSAnnualFreeAgents,validateUSAnnualContractBook,type USAnnualContractBook,type USAnnualContractDecision,type USAnnualCompensation,type USAnnualFreeAgentSigning} from './annual-contracts';
import {USRuleError} from './types';
import {recordUSLiveCompensation,type USLiveCompensationFacts} from './live-compensation';

/** Snapshot a zero-bonus C2 contract before replacing it. Bonuses, deferrals or other
 * negotiated compensation require a real audited input instead of this historical helper. */
export function recordUSHistoricalCompensation(personnel:USPersonnel,book:USAnnualContractBook,year:number,actualFacts?:Record<string,USLiveCompensationFacts>):USAnnualContractBook {
  if(actualFacts)return recordUSLiveCompensation(personnel,book,year,actualFacts);
  validatePersonnel(personnel);validateUSAnnualContractBook(book);const next=structuredClone(book);
  for(const [id,c] of Object.entries(personnel.contracts)){
    if(c.signingBonusUSD!==0)throw new USRuleError('contract');
    const salary=c.salaries.find(r=>r.year===year);if(!salary)throw new USRuleError('contract');
    // B-pay approved: bootstrap lacks actual salary days. Preserve this conservative
    // comparison basis as such, instead of labeling a fictional payment as actual salary.
    const row:USAnnualCompensation={year,majorUSD:salary.majorUSD,minorAnnualUSD:Math.max(salary.majorUSD,salary.minorAnnualUSD??0),basis:'B-pay-bootstrap-conservative'};
    const old=next.compensation[id]?.find(r=>r.year===year);
    if(old&&JSON.stringify(old)!==JSON.stringify(row))throw new USRuleError('contract');
    if(!old)(next.compensation[id]??=[]).push(row);
    next.compensation[id]!.sort((a,b)=>a.year-b.year);
  }
  return next;
}

/** The initializer supplies each next assignment's published 2026 weekly scale. Keeping
 * contract terms and advancing their credited-season counter are separate operations. */
export function autoRenewUSHistoricalContracts(personnel:USPersonnel,book:USAnnualContractBook,completedYear:number,minorWeeklyById:Record<string,number>,actualFacts?:Record<string,USLiveCompensationFacts>):{personnel:USPersonnel;book:USAnnualContractBook} {
  const recorded=recordUSHistoricalCompensation(personnel,book,completedYear,actualFacts),plans=planUSAnnualContracts(personnel,recorded,completedYear),decisions:USAnnualContractDecision[]=[],year=completedYear+1;
  const oldClubs=Object.fromEntries(plans.map(p=>[p.id,p.clubId]));
  for(const plan of plans){
    if(plan.needs.length)throw new USRuleError('contract');
    const current=personnel.contracts[plan.id]!,weekly=minorWeeklyById[plan.id];
    if(weekly===undefined||!Number.isSafeInteger(weekly)||weekly<0)throw new USRuleError('contract');
    if(plan.status==='signed')decisions.push({id:plan.id,action:'keep'});
    else if(plan.status==='majorFreeAgent'||plan.status==='minorFreeAgent')decisions.push({id:plan.id,action:'freeAgency'});
    else if(plan.status==='minorControlled')decisions.push({id:plan.id,action:'continueMinor',salary:{year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:Math.max(weekly!,current.salaries.at(-1)!.minorWeeklyUSD)}});
    else{
      const history=recorded.compensation[plan.id]!,prior=history.find(r=>r.year===completedYear)!,two=history.find(r=>r.year===completedYear-1);
      // A player's first professional season is the only legitimate absence of prior evidence.
      if(!two&&personnel.players[plan.id]!.proSince<completedYear)throw new USRuleError('contract');
      const salaryCut={previousMajorUSD:prior.majorUSD,twoYearsPriorMajorUSD:two?.majorUSD??null,previousMinorUSD:prior.minorAnnualUSD};
      decisions.push({id:plan.id,action:'renew',salaryCut,contract:proposeUSControlledRenewal(personnel,plan,salaryCut,{signingBonusUSD:0,noTrade:false,waivedExpansionProtection:current.waivedExpansionProtection})});
    }
  }
  const result=applyUSAnnualContractDecisions(personnel,recorded,completedYear,decisions),signings:USAnnualFreeAgentSigning[]=[];
  for(const id of result.freeAgents){
    const plan=plans.find(p=>p.id===id)!,career=result.personnel.careers[id]!,weekly=minorWeeklyById[id]!;
    const minor=plan.status==='minorFreeAgent',years=minor?1:plan.proposal!.years;
    const contract:USDContract={clubId:oldClubs[id]!,kind:minor?'minor':'major',signedYear:year,majorSalaryGuaranteed:!minor,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:Array.from({length:years},(_,i)=>({year:year+i,majorUSD:minor?MAJOR_MINIMUM_USD_2026:plan.proposal!.majorUSD,minorWeeklyUSD:weekly,...(!minor?{minorAnnualUSD:fortyManMinorMinimum(serviceTotal(career.service).total>0,career.majorContractStartYears.some(y=>y<year))}:{})}))};
    signings.push({id,contract,...(minor?{minorTerm:{startYear:year,signedOn:null,first:false,seasons:1 as const,creditedYears:[]}}:{reserveSelection:personnel.reserve40[oldClubs[id]!]!.includes(id)}),continuousClubSince:personnel.careers[id]!.continuousClubSince});
  }
  return signings.length?signUSAnnualFreeAgents(result.personnel,result.book,signings):{personnel:result.personnel,book:result.book};
}
