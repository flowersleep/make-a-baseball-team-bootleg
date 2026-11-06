/** Identify each unchanged UPC from dated evidence, independently of the
 * season-end snapshot. A later signed winter UPC does not replace that snapshot. */
import type {USGameState} from './state';
import type {USPayrollLedger} from './payroll-ledger';
import type {USDContract} from './personnel';
import type {USCareerTransactions} from './career-transactions';
import {usAssignedUPCKey} from './cbt-assignment-compensation';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';

type Winter=Extract<USGameState,{phase:'offseason'}>;
type Event=USCareerTransactions['players'][string]['events'][number];
export interface USGuaranteedAssignmentCandidate {id:string;c:USDContract;events:Event[];replacesClosing:boolean}

export function usGuaranteedAssignmentCandidates(s:Winter,observed?:USPayrollLedger):USGuaranteedAssignmentCandidate[] {
 const budget=s.records.budget;if(!budget)throw new USRuleError('contract');
 const ledgers=new Map<number,USPayrollLedger>();
 for(const a of s.records.archives??[])if(a.year<s.year)ledgers.set(a.year,a.payroll);
 for(const a of s.records.completedSeasons??[])if(a.year<s.year){const ledger=a.financialPayroll?.ledger??a.administration?.payroll;if(ledger)ledgers.set(a.year,ledger);}
 if(observed)ledgers.set(s.year,observed);
 const contractOn=(id:string,date:string)=>ledgers.get(Number(date.slice(0,4)))?.contractEvidence?.players[id]?.find(r=>r.from<=date&&r.through>=date)?.contract;
 const groups=new Map<string,USGuaranteedAssignmentCandidate>();
 for(const [id,owner] of Object.entries(budget.ownership.players)){
  const closing=s.closingContracts[id];
  for(const event of owner.events){
   if(!event.fromClub||!event.toClub||event.fromClub===event.toClub||event.date<`${s.year-1}-12-02`||event.date>`${s.year}-12-01`)continue;
   const c=event.assignedContract?{...event.assignedContract,clubId:event.fromClub}:contractOn(id,addCalendarDays(event.date,-1));
   if(!c){
    const after=contractOn(id,event.date);
    if(closing?.kind==='major'&&closing.majorSalaryGuaranteed===true||after?.kind==='major'&&after.majorSalaryGuaranteed===true)throw new USRuleError('contract');
    continue;
   }
   if(c.kind!=='major'||c.majorSalaryGuaranteed!==true)continue;
   if(c.clubId!==event.fromClub)throw new USRuleError('contract');
   const key=usAssignedUPCKey(c),replacesClosing=!!closing&&key===usAssignedUPCKey(closing);
   // A separately signed post-season contract covering only future seasons is
   // additional evidence, not a replacement for this year's tax allocation.
   if(!replacesClosing&&(!c.signedOn||c.signedOn<=s.closingSeason.registration.closing||c.salaries.some(r=>r.year<=s.year)||!c.acceptedQualifyingOffer&&c.previousTerms?.some(t=>t.kind==='major')))throw new USRuleError('contract');
   const groupKey=JSON.stringify([id,key]),group=groups.get(groupKey)??{id,c,events:[],replacesClosing};group.events.push(event);groups.set(groupKey,group);
  }
 }
 for(const group of groups.values()){
  const {id,c,events,replacesClosing}=group,closing=s.closingContracts[id],atClose=contractOn(id,s.closingSeason.registration.closing);
  if(events.some((e,i)=>i>0&&(e.fromClub!==events[i-1]!.toClub||e.date<=events[i-1]!.date)))throw new USRuleError('contract');
  if(replacesClosing&&events.at(-1)!.toClub!==closing!.clubId&&(!atClose||atClose.clubId!==closing!.clubId||usAssignedUPCKey(atClose)!==usAssignedUPCKey(c)))throw new USRuleError('contract');
 }
 return [...groups.values()];
}
