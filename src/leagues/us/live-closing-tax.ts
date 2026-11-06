/** Closing-season classification is derived from signed Major UPCs and actual
 * salary. Non40 winter training cannot change this completed Major tax base. */
import type {USGameState} from './state';
import {calculateUSPlainContractCBT,calculateUSSplitContractCBT,settleUSClubCBT,combineUSCBTContractValues,usCBTContractLeaves,type USCBTContractValue} from './cbt-accounting';
import {valueUSNewGuaranteedCBT,valueUSGuaranteedCBT} from './cbt-contract-allocation';
import type {USDContract} from './personnel';
import {createUSFixedFinancialPolicy} from './financial-policy';
import {usFixedClubClassification} from './club-classification';
import {USRuleError} from './types';
import {valueUSObservedMajorEarningsCBT} from './closing-split-tax';
import {collectUSSingleYearTerminations,usCBTContractTermsKey} from './cbt-terminated-upc';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import {usMajorPayrollDaySalary,type USPayrollLedger,type USPayrollReceipt,type USPayrollClubCalendar} from './payroll-ledger';
import type {USReleasedObligation} from './roster-transactions';
import {addCalendarDays} from './calendar';
import {valueUSReleasedBeforeNewGuarantee} from './cbt-rehired-guarantee';
import {closingUSAssignedGuarantees} from './live-assignment-tax';
import {closingUSContinuingReleases} from './live-release-tax';
import type {USCBTContinuingRelease} from './cbt-continuing-release';
type Winter=Extract<USGameState,{phase:'offseason'}>;
const salaryTerms=(c:USDContract)=>JSON.stringify({kind:c.kind,signedYear:c.signedYear,signedOn:c.signedOn,guaranteed:c.majorSalaryGuaranteed,bonus:c.signingBonusUSD,salaries:[...c.salaries].sort((a,b)=>a.year-b.year).map(r=>({year:r.year,majorUSD:r.majorUSD}))});
export function closingUSLiveCBT(s:Winter,observed?:{ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>;releasedObligations:USReleasedObligation[]}){
 const archived=s.records.completedSeasons?.find(r=>r.year===s.year),b=s.records.budget;
 if(!archived||!b)throw new USRuleError('contract');
 const retained=s.winter?.payroll.ledgers[s.year];let payroll=observed?.receipt??archived.payrollReceipt;
 let ledger=observed?.ledger??archived.financialPayroll?.ledger??(retained?.through===payroll.through?retained:undefined)??archived.administration?.payroll;
 if(!ledger?.contractEvidence&&(b.actuals??[]).filter(a=>a.year<s.year).some(a=>Object.values(a.cbt).some(c=>(c.continuingReleaseObligations??[]).some(p=>p.release.contract.salaries.some(y=>y.year>=s.year))||usCBTContractLeaves(c.contractValues??[]).some(v=>v.continuedRelease&&v.contract?.salaries.some(y=>y.year>=s.year)))))throw new USRuleError('contract');
 let continuingReleaseObligations:Record<string,USCBTContinuingRelease[]>={};
 const splitIds=new Set<string>(),splitAllocations:Record<string,USCBTContractValue[]>={};
 const rehired=new Map<string,USReleasedObligation[]>();
 const appendAllocations=(allocations:Record<string,USCBTContractValue[]>)=>{for(const [club,rows] of Object.entries(allocations))(splitAllocations[club]??=[]).push(...rows);};
 let calendars=observed?.calendars??archived.financialPayroll?.calendars;
 if(ledger?.contractEvidence){
  let releases=observed?.releasedObligations??archived.financialPayroll?.releasedObligations??(ledger===retained?s.winter?.transactions.releasedObligations:undefined)??s.closingSeason.rosterTransactions?.releasedObligations??[];
  const priorPayroll=[...(s.records.archives??[]).filter(a=>a.year<s.year).map(a=>a.payroll),...(s.records.completedSeasons??[]).filter(a=>a.year<s.year).map(a=>a.financialPayroll?.ledger??a.administration?.payroll)].filter((l):l is USPayrollLedger=>!!l);
  const clubs=s.clubs.filter(c=>!s.closingSeason.participatingClubs||s.closingSeason.participatingClubs.includes(c.id));
  calendars??={...createUSPayrollClubCalendars({...s.closingSeason,year:s.year,clubs},s.closingSeason.historicalMinorPostseason),...s.closingSeason.foundingTraining?.calendars};
  const continued=closingUSContinuingReleases(s,{ledger,receipt:payroll,calendars,releases});
  continuingReleaseObligations=continued.obligations;
  appendAllocations(continued.allocations);
  if(continued.ids.size){
   ledger=continued.ledger;payroll=continued.receipt;releases=continued.releases;
   s={...s,closingContracts:Object.fromEntries(Object.entries(s.closingContracts).filter(([id])=>!continued.ids.has(id)))};
  }
  const terminated=collectUSSingleYearTerminations(ledger,releases,priorPayroll);
  for(const id of new Set([...Object.keys(s.closingContracts),...Object.keys(ledger.players),...ledger.payments.map(p=>p.playerId),...terminated.keys()])){
   const c=s.closingContracts[id];
   if(c?.kind==='major'&&c.majorSalaryGuaranteed!==false&&!terminated.get(id)?.has(usCBTContractTermsKey(c))){
    const earlier=releases.filter(r=>r.playerId===id&&r.contract.kind==='major'&&r.contract.salaries.some(y=>y.year===s.year)&&c.signedOn&&r.date<=c.signedOn&&usCBTContractTermsKey(r.contract)!==usCBTContractTermsKey(c));
    if(earlier.length){
     appendAllocations(valueUSReleasedBeforeNewGuarantee({ledger,receipt:payroll,calendars,playerIds:[id],releasedObligations:releases,priorPayroll},id,c));
     rehired.set(id,earlier);
    }
    continue;
   }
   if(terminated.has(id)||c?.kind==='major'||ledger.players[id]?.some(r=>r.contractKind==='major')||ledger.contractEvidence?.players[id]?.some(r=>r.contract?.kind==='major'&&r.contract.salaries.some(y=>y.year===s.year)))splitIds.add(id);
  }
  if(splitIds.size){
   appendAllocations(valueUSObservedMajorEarningsCBT({ledger,receipt:payroll,calendars,playerIds:[...splitIds],releasedObligations:releases,priorPayroll}));
  }
 }
 // Released Major UPCs require their continuing-obligation allocations. Never
 // silently omit their already observed salary just because they left the roster.
 for(const [id,p] of Object.entries(payroll.players))if((p.majorUSD||p.minorSplitUSD)&&s.closingContracts[id]?.kind!=='major'&&!splitIds.has(id))throw new USRuleError('contract');
 const assigned=closingUSAssignedGuarantees(s,ledger?{ledger,receipt:payroll,calendars:calendars??{}}:undefined);
 appendAllocations(assigned.allocations);
 const benefit=createUSFixedFinancialPolicy(s.year,s.closingSeason.participatingClubs?.length===30?30:32).benefits;
 return Object.fromEntries(s.clubs.map(club=>{
  const previousActual=[...(b.actuals??[])].reverse().find(y=>y.year<s.year),previousForecast=[...b.forecasts].reverse().find(y=>y.year<s.year);
  const prior=previousActual?.cbt[club.id]??previousForecast?.clubs[club.id]?.cbt;
  const contracts:USCBTContractValue[]=Object.entries(s.closingContracts).filter(([id,c])=>c.clubId===club.id&&c.kind==='major'&&!splitIds.has(id)&&!assigned?.ids.has(id)).map(([id,c])=>{
   const pay=payroll.players[id],events=b.ownership.players[id]?.events;
   if(!pay||events?.some(e=>e.fromClub!==null&&e.date>=s.closingSeason.registration.opening&&e.date<=s.closingSeason.registration.closing&&e.fromClub!==e.toClub&&!(rehired.has(id)&&(e.date<c.signedOn!||e.date===c.signedOn&&e.toClub===null&&rehired.get(id)!.some(r=>r.date===e.date&&r.clubId===e.fromClub)))))throw new USRuleError('contract');
   const receiptId=`live-closing-payroll:${s.year}:${id}`,earnings=pay.majorUSD+pay.minorSplitUSD;
   if(c.majorSalaryGuaranteed===false)return {id,valueUSD:calculateUSSplitContractCBT(c,s.year,earnings,0),receiptId};
   // Never fold earnings under a previous split/different guaranteed UPC or a
   // Rule5 shared obligation into the closing guaranteed contract's plain AAV.
   if(!rehired.has(id)&&ledger?.contractEvidence&&calendars)for(const row of ledger.players[id]??[])for(let date=row.from;date<=row.through;date=addCalendarDays(date,1)){
    const cal=calendars[row.clubId];if(!cal)throw new USRuleError('calendar');
    if(!usMajorPayrollDaySalary(row,date,cal))continue;
    const actual=ledger.contractEvidence.players[id]?.find(r=>r.from<=date&&r.through>=date)?.contract;
    if(!actual||row.rule5Share||actual.clubId!==c.clubId||salaryTerms(actual)!==salaryTerms(c)||!row.majorSalaryGuaranteed||row.majorUSD!==c.salaries.find(r=>r.year===s.year)?.majorUSD)throw new USRuleError('contract');
   }
   const firstYear=Math.min(...c.salaries.map(r=>r.year)),cached=usCBTContractLeaves(prior?.contractValues??[]).find(v=>v.id===id&&v.contract&&v.valuation&&salaryTerms(v.contract)===salaryTerms(c))?.valuation;
   if(cached){const valuation=valueUSGuaranteedCBT(c,cached);return {id,valueUSD:valuation.salaryByYear[s.year]!,receiptId,contract:c,valuation};}
   if(firstYear===s.year){
    const window={opening:s.closingSeason.registration.opening,closing:s.closingSeason.registration.closing},from=c.signedOn&&c.signedOn>window.opening?c.signedOn:window.opening;
    const valuation=valueUSNewGuaranteedCBT(c,window,from);return {id,valueUSD:valuation.salaryByYear[s.year]!,receiptId,contract:c,valuation};
   }
   // Existing flat, bonus-free C1 contracts retain their annual AAV even if the
   // unavailable original first season was partial. Non-flat late deals require
   // the retained valuation above, not a guessed historical opening date.
   const flat=c.signingBonusUSD===0&&c.salaries.every(r=>r.majorUSD===c.salaries[0]!.majorUSD);
   if(!flat&&c.signedOn&&c.signedOn>=`${firstYear}-01-01`)throw new USRuleError('contract');
   // Keep the proven UPC even when its original partial-year weight is unknown.
   // Do not manufacture a full first season merely to retain its flat AAV.
   return {id,valueUSD:calculateUSPlainContractCBT(c,s.year,{scope:'unchangedPlainContract',signedBeforeOpeningDay:true,actualBaseballSalaryUSD:earnings,earnedBonusesUSD:0,salaryLostToInactiveListUSD:0}),receiptId,contract:c};
  });
  contracts.push(...splitAllocations[club.id]??[]);
  return [club.id,settleUSClubCBT({year:s.year,clubId:club.id,contracts:combineUSCBTContractValues(contracts),adjustments:assigned?.adjustments[club.id]??[],assignmentReconciliations:assigned?.receipts[club.id],continuingReleaseObligations:continuingReleaseObligations[club.id],benefits:benefit,previousConsecutiveTaxYears:prior?.tax.nextConsecutiveTaxYears??0,previousConsecutiveSecondSurchargeYears:prior?.tax.nextConsecutiveSecondSurchargeYears??0})];
 }));
}
export function closingUSQOClassifications(s:Winter){
 const cbt=closingUSLiveCBT(s),expansion=s.setup.expansion.map(c=>c.id);
 return Object.fromEntries(s.clubs.map(c=>[c.id,usFixedClubClassification(c.id,cbt[c.id]!.tax.total>0,expansion)]));
}
