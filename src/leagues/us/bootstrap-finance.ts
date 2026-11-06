/** F-est, adopted 2026-10-29: a budget forecast for years with no simulated games.
 * Preserve the forecast and its inputs; never write these amounts into actual pay,
 * attendance, service, career or match-result ledgers. */
import {US_ECONOMY,seasonEconomy,type EconomySeasonInput} from './economy';
import {createUSFixedFinancialPolicy,type USApprovedFinancialPolicy} from './financial-policy';
import {settleUSClubCBT,type USCBTClubReceipt} from './cbt-accounting';
import {historicalUSPayrollTemplates} from './historical-budget-planning';
import {salaryT0MinorPlayer} from './minor-payroll-calendar';
import {validatePersonnel,type USPersonnel} from './personnel';
import {US_LEVELS,type USOrganization} from './player-supply';
import type {USFirstEntryRecord} from './entry-record';
import {USRuleError,type USClub} from './types';
import {recordUSCashSettlement,type USCashLedger} from './cash-ledger';
export interface USBootstrapFinanceForecast {
 version:1;year:number;basis:'F-est-budget-forecast';policy:USApprovedFinancialPolicy;
 payrollBasis:'annual-contract-rates-and-T0';postseasonExcluded:true;
 clubs:Record<string,{input:EconomySeasonInput;result:ReturnType<typeof seasonEconomy>;cbt:USCBTClubReceipt;players:{id:string;majorUSD:number;minorUSD:number;cbtUSD:number}[]}>;
}
export function forecastUSBootstrapFinance(input:{year:number;seed:string;clubs:USClub[];personnel:USPersonnel;entries:Record<string,USFirstEntryRecord>;organizations:Record<string,USOrganization>;previousTax:Record<string,{consecutiveTaxYears:number;consecutiveSecondSurchargeYears:number}>}):USBootstrapFinanceForecast {
 const {year,seed,clubs,personnel,entries,organizations,previousTax}=input;validatePersonnel(personnel);
 if(!seed||!Number.isSafeInteger(year)||clubs.length!==30)throw new USRuleError('clubs');
 const templates=historicalUSPayrollTemplates(clubs,year),policy=createUSFixedFinancialPolicy(year,30),forecast:USBootstrapFinanceForecast={version:1,year,basis:'F-est-budget-forecast',policy,payrollBasis:'annual-contract-rates-and-T0',postseasonExcluded:true,clubs:{}};
 for(const club of clubs){
  const owned=personnel.rights[club.id],org=organizations[club.id],prior=previousTax[club.id],calendar=templates[club.id];
  if(!owned||!org||!prior||!calendar||Object.values(org).flat().length!==owned.length||new Set(Object.values(org).flat()).size!==owned.length||Object.values(org).flat().some(id=>!owned.includes(id)))throw new USRuleError('roster');
  const players=owned.map(id=>{
   const c=personnel.contracts[id]!,row=c.salaries.find(r=>r.year===year),entry=entries[id],level=US_LEVELS.find(l=>org[l].includes(id));
   if(!row||!entry||!level||c.majorSalaryGuaranteed===undefined)throw new USRuleError('contract');
   let majorUSD=0,minorUSD=0;
   if(c.kind==='minor'){
    if(level==='MLB')throw new USRuleError('roster');
    minorUSD=salaryT0MinorPlayer(calendar.minor,entry.firstSignedOn,level,'minor',row.minorWeeklyUSD).usd;
   }else if(c.majorSalaryGuaranteed||level==='MLB')majorUSD=row.majorUSD;
   else{
    const period=calendar.minor.levels[level],days=Math.round((Date.parse(period.paidSeasonClosing)-Date.parse(period.paidSeasonOpening))/86400000)+1;
    minorUSD=Math.max(row.minorAnnualUSD??0,row.minorWeeklyUSD*days/7);
   }
   // This is a labelled tax forecast. The actual-pay CBT helper is deliberately
   // not called with fictional observed earnings during the quick twenty years.
   const cbtUSD=c.kind==='minor'?0:c.majorSalaryGuaranteed?(c.salaries.reduce((n,r)=>n+r.majorUSD,0)+c.signingBonusUSD)/c.salaries.length:majorUSD+minorUSD+(year===c.signedYear?c.signingBonusUSD:0);
   return {id,majorUSD,minorUSD,cbtUSD};
  });
  const receiptId=`${seed}:F-est:${year}:${club.id}`;
  const cbt=settleUSClubCBT({year,clubId:club.id,contracts:players.filter(p=>personnel.contracts[p.id]!.kind==='major').map(p=>({id:p.id,valueUSD:p.cbtUSD,receiptId:receiptId+':contract-forecast:'+p.id})),adjustments:[],benefits:policy.benefits,previousConsecutiveTaxYears:prior.consecutiveTaxYears,previousConsecutiveSecondSurchargeYears:prior.consecutiveSecondSurchargeYears});
  const economic:EconomySeasonInput={profile:'standard',homeGames:81,attendance:81*US_ECONOMY.baselineAttendance,payroll:Math.round(players.reduce((n,p)=>n+p.majorUSD,0)),minorPayroll:Math.round(players.reduce((n,p)=>n+p.minorUSD,0)),signingBonuses:owned.reduce((n,id)=>n+(personnel.contracts[id]!.signedYear===year?personnel.contracts[id]!.signingBonusUSD:0),0),tax:cbt.tax.total,construction:0,postseasonNet:0};
  forecast.clubs[club.id]={input:economic,result:seasonEconomy(economic),cbt,players};
 }
 return forecast;
}
/** Year-end budget roll-forward, including payments already posted individually.
 * A negative forecast cash balance remains negative and must constrain later bids. */
export function commitUSBootstrapFinance(book:USCashLedger,forecast:USBootstrapFinanceForecast):USCashLedger {
 if(forecast.version!==1||forecast.basis!=='F-est-budget-forecast'||forecast.policy.benefitsBasis!=='B-fixed-game-estimate'||forecast.year!==forecast.policy.year)throw new USRuleError('contract');
 let next=book;
 for(const [club,row] of Object.entries(forecast.clubs)){
  if(JSON.stringify(row.result)!==JSON.stringify(seasonEconomy(row.input))||row.input.tax!==row.cbt.tax.total||row.cbt.year!==forecast.year)throw new USRuleError('contract');
  const included=book.payments.filter(p=>p.clubId===club&&Number(p.date.slice(0,4))===forecast.year);
  if(included.some(p=>p.kind!=='signingBonus')||included.reduce((n,p)=>n+p.usd,0)>row.input.signingBonuses)throw new USRuleError('contract');
  const id=`F-est:${forecast.year}:${club}`;
  next=recordUSCashSettlement(next,{id,clubId:club,year:forecast.year,date:`${forecast.year}-12-31`,netUSD:row.result.net,includedPaymentIds:included.map(p=>p.id),receiptId:forecast.policy.receiptId+':'+id,basis:'F-est-budget-forecast'});
 }return next;
}
