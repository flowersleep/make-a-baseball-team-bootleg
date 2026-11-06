import {expect,it} from 'vitest';
import {series} from '../src/leagues/us/postseason';
import type {USMajorPostseason,USLiveSeries,USPostRound} from '../src/leagues/us/postseason-flow';
import {settleUSPostseasonFinance} from '../src/leagues/us/postseason-finance';
import {calculateUSCBTBenefits,calculateUSPlainContractCBT,settleUSClubCBT} from '../src/leagues/us/cbt-accounting';
import {settleUSFinancialSeason} from '../src/leagues/us/financial-season';
import {seasonEconomy} from '../src/leagues/us/economy';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USScore} from '../src/leagues/us/season';
import type {USPayrollReceipt} from '../src/leagues/us/payroll-ledger';
function postseason():USMajorPostseason {
 const all:USLiveSeries[]=[],scores:USScore[]=[];
 const add=(id:string,high:string,low:string,round:USPostRound,wins:2|3|4)=>{
  const base=series(id,high,low,wins),games=Array.from({length:wins},(_,n)=>({id:id+':'+n,date:'2026-10-01',level:'MLB' as const,home:base.homeOrder[n]==='high'?high:low,away:base.homeOrder[n]==='high'?low:high,hs:base.homeOrder[n]==='high'?1:0,as:base.homeOrder[n]==='high'?0:1,innings:9}));
  scores.push(...games);all.push({...base,round,league:round==='ws'?'world':high.startsWith('A')?'A':'B',dates:games.map(g=>g.date),wins:{[high]:wins,[low]:0},gameIds:games.map(g=>g.id),winner:high,rosters:{},rosterFacts:{}});
 };
 for(const l of ['A','B']){add(l+'wc1',l+'3',l+'6','wc',2);add(l+'wc2',l+'4',l+'5','wc',2);add(l+'ds1',l+'1',l+'4','ds',3);add(l+'ds2',l+'2',l+'3','ds',3);add(l+'lcs',l+'1',l+'2','lcs',4);}add('ws','A1','B1','ws',4);
 return {version:1,year:2026,seed:'finance-test',seeds:{A:[],B:[]},calendar:{} as never,eligibility:{cutoff:'2026-08-31',clubs:{}},series:all,scores,lines:{},arms:{},rotation:{},worldHomeDecision:null,champion:'A1'};
}
it('retains owner support and contractual costs but grants no major income under E-rev0',()=>{
 const input={profile:'standard' as const,phase:'preparation' as const,homeGames:0,attendance:0,payroll:5000000,minorPayroll:12000000,signingBonuses:1000000,tax:0,construction:0,postseasonNet:0};
 const r=seasonEconomy(input);expect(r.revenue).toEqual({gate:0,concessions:0,broadcast:0,sponsors:0,merchandise:0});expect(r.support).toBe(35000000);expect(r.cost).toBe(52000000);expect(r.net).toBe(-17000000);expect(r.expenses.payroll).toBe(5000000);
 expect(()=>seasonEconomy({...input,homeGames:1})).toThrow();expect(()=>seasonEconomy({...input,postseasonNet:1})).toThrow();
 expect(seasonEconomy({...input,phase:'major'}).income).toBe(75000000);
});
const benefits=()=>calculateUSCBTBenefits({participants:32,previousExtendedActualUSD:300000000,previousSalaryTotalUSD:5000000000,currentSalaryTotalUSD:5100000000,previousCBTFundingDeductionUSD:0,preArbitrationAllocation:'equalPool',policyReceiptId:'explicit-test-policy'});
it('prorates founding fixed items by actual days while keeping actual pay and bonuses whole',()=>{
 const input={profile:'standard' as const,phase:'founding' as const,foundingPeriod:{year:2028,startedOn:'2028-07-02'},homeGames:0,attendance:0,payroll:5000000,minorPayroll:8000000,signingBonuses:1000000,tax:0,construction:0,postseasonNet:0};
 const r=seasonEconomy(input);expect(r.proration).toMatchObject({days:183,yearDays:366});expect(r.support).toBe(17500000);
 expect(r.expenses).toMatchObject({staff:4000000,maintenance:4000000,benefits:7500000,payroll:5000000,bonuses:1000000,minors:8000000,operations:0});expect(r.minorBudget).toEqual({base:7500000,payroll:8000000,excess:500000});expect(r.income).toBe(0);
 expect(()=>seasonEconomy({...input,foundingPeriod:undefined})).toThrow();expect(()=>seasonEconomy({...input,foundingPeriod:{year:2028,startedOn:'2027-07-02'}})).toThrow();
});
it('conserves actual postseason gate receipts and keeps player shares out of club revenue',()=>{
 const p=postseason(),out=settleUSPostseasonFinance({postseason:p,games:p.scores.map(g=>({gameId:g.id,paidAttendance:20000,visitorTravelUSD:100000})),leagueAssessment:{wc:.15,ds:.15,lcs:.15,ws:.15},playerPoolGuaranteeMultiplier:1,policyReceiptId:'explicit-test-policy'});
 expect(out.gateUSD).toBe(22400000);expect(out.poolContributionsUSD).toBe(12960000);expect(out.playerPools.A1!.fromGateUSD).toBe(4665600);expect(out.playerPools.B1!.share).toBe(.24);expect(Object.keys(out.playerPools)).toHaveLength(12);expect(out.leaguePoolGuaranteeTopUpUSD).toBe(0);
 const remaining=Object.values(out.clubs).reduce((sum,c)=>sum+c.gateShareUSD+c.travelReimbursementUSD,0);expect(out.gateUSD).toBe(out.leagueAssessmentUSD+out.poolContributionsUSD+remaining);
 expect(Object.values(out.clubs).reduce((sum,c)=>sum+c.netUSD,0)).toBe(4800000);
 expect(()=>settleUSPostseasonFinance({postseason:p,games:[],leagueAssessment:{wc:.15,ds:.15,lcs:.15,ws:.15},playerPoolGuaranteeMultiplier:1,policyReceiptId:'x'})).toThrow();
});
it('separates CBA benefit allocation and guaranteed AAV from split cash salary',()=>{
 const b=benefits();expect(b.extendedTotalUSD).toBe(312000000);expect(b.preArbitrationPerClubUSD).toBe(1562500);
 const c:USDContract={clubId:'A1',kind:'major',signedYear:2026,signedOn:'2025-11-10',salaries:[{year:2026,majorUSD:10000000,minorWeeklyUSD:0,minorAnnualUSD:127100},{year:2027,majorUSD:20000000,minorWeeklyUSD:0,minorAnnualUSD:127100}],majorSalaryGuaranteed:true,signingBonusUSD:2000000,noTrade:false,waivedExpansionProtection:false};
 const f={scope:'unchangedPlainContract' as const,signedBeforeOpeningDay:true as const,actualBaseballSalaryUSD:10000000,earnedBonusesUSD:0,salaryLostToInactiveListUSD:0};
 expect(calculateUSPlainContractCBT(c,2026,f)).toBe(16000000);
 expect(calculateUSPlainContractCBT({...c,majorSalaryGuaranteed:false,salaries:[c.salaries[0]!]},2026,{...f,actualBaseballSalaryUSD:500000})).toBe(2500000);
 expect(calculateUSPlainContractCBT({...c,majorSalaryGuaranteed:false},2026,{...f,actualBaseballSalaryUSD:500000})).toBe(2500000);
 expect(calculateUSPlainContractCBT({...c,majorSalaryGuaranteed:false},2027,{...f,actualBaseballSalaryUSD:127100})).toBe(127100);
 expect(()=>calculateUSCBTBenefits({...{participants:32 as const,previousExtendedActualUSD:1,previousSalaryTotalUSD:1,currentSalaryTotalUSD:1,previousCBTFundingDeductionUSD:3500001,preArbitrationAllocation:'equalPool' as const,policyReceiptId:'x'}})).toThrow();
});
it('settles complete F1 receipts with actual home attendance, M2 pay and explicit tax while refusing provisional data',()=>{
 const p=postseason(),post=settleUSPostseasonFinance({postseason:p,games:p.scores.map(g=>({gameId:g.id,paidAttendance:20000,visitorTravelUSD:100000})),leagueAssessment:{wc:.15,ds:.15,lcs:.15,ws:.15},playerPoolGuaranteeMultiplier:1,policyReceiptId:'test'});
 const cbt=settleUSClubCBT({year:2026,clubId:'A1',contracts:[{id:'all',valueUSD:125000000,receiptId:'test'}],adjustments:[],benefits:benefits(),previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0});
 const pay={majorUSD:125000000,minorT0USD:12000000,minorSplitUSD:0,signingBonusUSD:0,terminationUSD:0,postseasonUSD:0,totalUSD:137000000,minorPayrollUSD:12000000,m2BaseUSD:15000000,m2ExcessUSD:0,economyMajorPayrollUSD:125000000,economyMinorPayrollUSD:12000000};
 const payroll:USPayrollReceipt={year:2026,through:'2026-12-31',complete:true,players:{},clubs:{A1:pay}},regularScores:USScore[]=Array.from({length:81},(_,n)=>({id:'reg'+n,date:'2026-06-01',level:'MLB',home:'A1',away:'B6',hs:1,as:0,innings:9}));
 const input={year:2026,clubId:'A1',profile:'standard' as const,openingCashUSD:70000000,regularScores,paidAttendance:Object.fromEntries(regularScores.map(g=>[g.id,20000])),payroll,cbt,postseason:post,constructionUSD:0,receiptId:'annual-2026-A1'};
 const out=settleUSFinancialSeason(input);expect(out.result.operating+out.result.support).toBe(560000);expect(out.closingCashUSD).toBe(70560000+Math.round(post.clubs.A1!.netUSD));expect(out.result.minorBudget.excess).toBe(0);
 const scenario=settleUSFinancialSeason({...input,scenario:'recession'});expect(scenario.input.scenario).toBe('recession');expect(scenario.result.support).toBe(26250000);expect(scenario.closingCashUSD).toBe(out.closingCashUSD-8750000);expect(scenario.result.expenses).toEqual(out.result.expenses);
 expect(()=>settleUSFinancialSeason({...input,payroll:{...payroll,complete:false}})).toThrow();expect(()=>settleUSFinancialSeason({...input,regularScores:[],paidAttendance:{}})).toThrow();expect(()=>settleUSFinancialSeason({...input,paidAttendance:{...input.paidAttendance,reg0:35001}})).toThrow();
});
