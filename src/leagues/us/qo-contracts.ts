/** Atomic acceptance of a QO by an incumbent before the annual FA-release batch.
 * Career service is unchanged and previous signed terms remain payroll evidence. */
import {validateUSQOSession,type USQOSession} from './qualifying-offers';
import {validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import {fortyManMinorMinimum} from './minor-contracts';
import {serviceTotal} from './service-history';
import {USRuleError} from './types';
export interface USQOContractReceipt {id:string;playerId:string;clubId:string;date:string;salaryYear:number;annualUSD:number;basis:'accepted-qualifying-offer'}
export function applyUSQOAcceptedContracts(personnel:USPersonnel,session:USQOSession,priorReceipts:readonly USQOContractReceipt[],releasedContracts:Record<string,USDContract>={}):{personnel:USPersonnel;receipts:USQOContractReceipt[]} {
 validatePersonnel(personnel);validateUSQOSession(session);
 const next=structuredClone(personnel),receipts:USQOContractReceipt[]=[];
 for(const p of Object.values(session.players)){
  if(p.response?.kind!=='accept')continue;
  const year=session.completedYear+1,id=`qo-contract:${year}:${p.id}`;
  if(priorReceipts.some(r=>r.id===id))throw new USRuleError('contract');
  const current=next.contracts[p.id],old=current??releasedContracts[p.id],career=next.careers[p.id],player=next.players[p.id];
  if(!old||old.kind!=='major'||old.clubId!==p.clubId||!career||!player||old.salaries.some(r=>r.year>=year)||p.eligibility!=='eligible')throw new USRuleError('contract');
  if(current){if(player.teamId!==p.clubId||player.status!=='active'||!next.reserve40[p.clubId]?.includes(p.id))throw new USRuleError('contract')}
  else{
   if(player.teamId!==null||player.status!=='freeAgent'||!next.rights[p.clubId]||!next.reserve40[p.clubId]||next.reserve40[p.clubId]!.length>=40)throw new USRuleError('contract');
   next.rights[p.clubId]!.push(p.id);next.reserve40[p.clubId]!.push(p.id);player.teamId=p.clubId;player.status='active';
  }
  const {previousTerms,...oldTerms}=old,contract:USDContract={clubId:p.clubId,kind:'major',signedYear:year,signedOn:p.response.date,majorSalaryGuaranteed:true,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:[{year,majorUSD:session.amountUSD,minorWeeklyUSD:0,minorAnnualUSD:fortyManMinorMinimum(serviceTotal(career.service).total>0,career.majorContractStartYears.some(y=>y<year))}],previousTerms:[...(previousTerms??[]),oldTerms]};
  // XX(B)(3): this is a new one-year UPC for the following season. The older
  // expired terms remain evidence, not a superseded salary obligation to reprice.
  contract.acceptedQualifyingOffer={receiptId:id,playerId:p.id,clubId:p.clubId,date:p.response.date,salaryYear:year,annualUSD:session.amountUSD};
  next.contracts[p.id]=contract;career.majorContractStartYears=[...new Set([...career.majorContractStartYears,year])].sort((a,b)=>a-b);
  receipts.push({id,playerId:p.id,clubId:p.clubId,date:p.response.date,salaryYear:year,annualUSD:session.amountUSD,basis:'accepted-qualifying-offer'});
 }
 validatePersonnel(next);return {personnel:next,receipts};
}
