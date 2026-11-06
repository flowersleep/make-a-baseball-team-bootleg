/** Atomic L2/RC1 transactions. Public entry points clone once; the coordinator
 * may use the explicit InPlace helpers only on its own uncommitted snapshot. */
import type {Player} from '../../model/types';
import {keepValue,isPitcher} from '../../league/players';
import type {USPlayingState} from './state';
import {USRuleError,MINOR_LEVELS,type MinorLevel} from './types';
import {addCalendarDays} from './calendar';
import {firstUSMinorTerm} from './annual-contracts';
import type {USInternationalSigning} from './international-session';
import {recordUSCashPayment,usCashBalance} from './cash-ledger';
import {recordUSPayrollPayment} from './payroll-ledger';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {emptyUSRosterTransactionBook} from './roster-transactions';
import {INITIAL_ROSTER_TARGETS} from './economy';

export function assertUSRecruitmentClock(s:USPlayingState):string {
 const date=s.date,a=s.season.liveAdministration;
 if(!date||!a||!s.records?.budget||a.through!==addCalendarDays(date,-1))throw new USRuleError('calendar');
 return date;
}
export function usMinorReleaseQuote(s:USPlayingState,id:string):{clubId:string;level:MinorLevel;amountUSD:number}|null {
 const filed=s.winter?.rule5;
 // MLR1(b): no ordinary release to reshuffle a filed Minor reserve list.
 if(filed&&filed.stage!=='complete'&&filed.filed.includes(s.personnel.contracts[id]?.clubId??'')&&s.date!>=filed.filedOn&&s.date!<=filed.date)return null;
 const p=s.personnel.players[id],c=s.personnel.contracts[id];if(!p||!c||!s.date||c.kind!=='minor'||c.majorSalaryGuaranteed!==false||s.personnel.reserve40[c.clubId]?.includes(id)||p.injuries?.some(i=>i.date<=s.date!&&addCalendarDays(i.date,i.days)>=s.date!))return null;
 const level=MINOR_LEVELS.find(l=>s.season.organizations[c.clubId]?.[l].includes(id))??(s.season.foundingTraining?.rosters[c.clubId]?.includes(id)?'Rookie':undefined);
 if(!level)return null;
 return {clubId:c.clubId,level,amountUSD:c.minorTerminationGuaranteeUSD??0};
}
export function chooseUSRecruitmentPlacement(s:USPlayingState,club:string,candidate:Player):{level:MinorLevel;releaseId?:string;releaseUSD:number}|null {
 const owned=s.personnel.rights[club];if(!owned)throw new USRuleError('clubs');
 if(owned.length<175){
  if(s.season.foundingTraining?.rosters[club])return {level:'Rookie',releaseUSD:0};
  const org=s.season.organizations[club];if(!org)throw new USRuleError('roster');
  const level=[...MINOR_LEVELS].sort((a,b)=>(INITIAL_ROSTER_TARGETS[b]-org[b].length)-(INITIAL_ROSTER_TARGETS[a]-org[a].length))[0]!;
  return {level,releaseUSD:0};
 }
 if(owned.length!==175)return null;
 for(const id of [...owned].sort((a,b)=>keepValue(s.personnel.players[a]!,s.year)-keepValue(s.personnel.players[b]!,s.year)||a.localeCompare(b,'en'))){
  if(keepValue(s.personnel.players[id]!,s.year)>=keepValue(candidate,s.year))continue;
  const release=usMinorReleaseQuote(s,id);if(!release)continue;
  const level=s.season.organizations[club]?.[release.level];
  // The original game needs a pitcher to construct a match. Do not strand an
  // affiliate without one; this is engine validity, not a new roster quota.
  if(level&&!isPitcher(candidate)&&!level.some(pid=>pid!==id&&isPitcher(s.personnel.players[pid]!)))continue;
  return {level:release.level,releaseId:id,releaseUSD:release.amountUSD};
 }
 return null;
}
export function releaseUSMinorInPlace(s:USPlayingState,id:string,allowTemporaryVacancy=false):void {
 const date=assertUSRecruitmentClock(s),quote=usMinorReleaseQuote(s,id),records=s.records!,budget=records.budget!;
 if(!quote)throw new USRuleError('roster');const {clubId:club,level,amountUSD}=quote;
 const org=s.season.organizations[club]?.[level],camp=s.season.foundingTraining?.rosters[club];
 if(!allowTemporaryVacancy&&org&&(org.length<=18||!org.some(pid=>pid!==id&&isPitcher(s.personnel.players[pid]!))))throw new USRuleError('roster');
 const contract=structuredClone(s.personnel.contracts[id]!),receiptId=`minor-release:${id}:${date}`;
 const transactions=s.season.rosterTransactions??=emptyUSRosterTransactionBook();
 if(transactions.events.some(e=>e.requestId===receiptId))throw new USRuleError('contract');
 budget.cash=recordUSCashPayment(budget.cash,{id:receiptId,clubId:club,date,usd:amountUSD,kind:'termination',receiptId,mandatory:true});
 recordUSPayrollPayment(s.season.liveAdministration!.payroll,{id:receiptId,playerId:id,clubId:club,date,kind:'termination',usd:amountUSD});
 transactions.releasedObligations.push({id:receiptId,playerId:id,clubId:club,date,contract,settlementReceiptId:`MinorUPC17b:${receiptId}`,amountUSD});
 transactions.events.push({requestId:receiptId,date,id,kind:'release',fromClub:club,toClub:null,fromLevel:level,toLevel:null,financialReceiptId:receiptId});
 budget.carryover[id]={kind:'minor',formerClub:{clubId:club,continuousClubSince:s.personnel.careers[id]!.continuousClubSince}};
 s.personnel.rights[club]=s.personnel.rights[club]!.filter(pid=>pid!==id);delete s.personnel.contracts[id];
 s.personnel.players[id]!.status='freeAgent';s.personnel.players[id]!.teamId=null;s.personnel.players[id]!.contract=null;
 if(org)s.season.organizations[club]![level]=org.filter(pid=>pid!==id);if(camp)s.season.foundingTraining!.rosters[club]=camp.filter(pid=>pid!==id);
 if(s.freeAgency)delete s.freeAgency.placements[id];
 delete records.annualBook.minorTerms[id];
 recordUSPlayerOwnershipInPlace(budget.ownership,s.personnel,records.entries,id,date);
}
export function commitUSFirstSigningInPlace(s:USPlayingState,signing:USInternationalSigning):void {
 const date=assertUSRecruitmentClock(s),records=s.records!,budget=records.budget!,{player,entry,contract,career,identity,level,bonusUSD}=signing,id=player.id,club=contract.clubId;
 if(s.personnel.players[id]||records.entries[id]||entry.firstSignedOn!==date||contract.signedOn!==date||contract.kind!=='minor'||s.personnel.rights[club]!.length>=175||bonusUSD>usCashBalance(budget.cash,club))throw new USRuleError('contract');
 const roster=s.season.foundingTraining?.rosters[club]??s.season.organizations[club]?.[level];if(!roster)throw new USRuleError('roster');
 if(s.season.foundingTraining?.rosters[club]&&level!=='Rookie')throw new USRuleError('roster');
 const receiptId=`first-contract:${id}:${date}`;
 budget.cash=recordUSCashPayment(budget.cash,{id:receiptId,clubId:club,date,usd:bonusUSD,kind:'signingBonus',receiptId,mandatory:false});
 recordUSPayrollPayment(s.season.liveAdministration!.payroll,{id:receiptId,playerId:id,clubId:club,date,kind:'signingBonus',usd:bonusUSD});
 s.personnel.players[id]=structuredClone(player);s.personnel.identities[id]=structuredClone(identity);s.personnel.careers[id]=structuredClone(career);s.personnel.contracts[id]=structuredClone(contract);s.personnel.rights[club]!.push(id);roster.push(id);
 if(s.freeAgency)s.freeAgency.placements[id]=s.season.foundingTraining?.rosters[club]?'Reserve':level;
 records.entries[id]=structuredClone(entry);records.annualBook.minorTerms[id]=firstUSMinorTerm(player.birthday,date);records.annualBook.compensation[id]=[];
 (s.season.firstSignedOn??={})[id]=date;
 const reg=s.season.registration;
 // A newly signed player was genuinely unattached on the already-observed dates.
 if(reg.through)reg.players[id]=[{from:reg.opening,through:reg.through,status:'unattached'}];
 recordUSPlayerOwnershipInPlace(budget.ownership,s.personnel,records.entries,id,date,true);
}
