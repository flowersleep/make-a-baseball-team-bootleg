import {afterEach,expect,it,vi} from 'vitest';
const gate=vi.hoisted(()=>({enabled:true}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {AVAILABLE_INVESTMENTS,buyInvestment,cancelInvestment,investmentAnnual,investmentEffect,investmentProblem,investmentVariable,validInvestments,investmentEventGoodwill} from '../src/league/club-investments';
import {insuranceDue,closeInsurance,observeClubInsurance,noteInsuredDamage,noteInsuredRestoration,validClubInsurance} from '../src/league/club-insurance';
import {investmentReport,settleInvestments} from '../src/league/club-investment-finance';
import {charterShare,checkSpend} from '../src/league/spending';
import {profileMonthlyFixedCash} from '../src/league/profile-cash-calendar';
import {contentMoney} from '../src/content/money';
import {setEra,withEra} from '../src/league/era';
import {registerProfileForTest} from '../src/rules/profile';
import {MLB_PROFILE} from '../src/rules/profiles/mlb';
import {NPB_PROFILE} from '../src/rules/profiles/npb';
import type {LeagueState} from '../src/league/state';
const state=()=>({seed:'investments',year:2030,phase:'offseason',offseason:{year:2030},user:{teamId:'u',fund:1e9,ledger:[],settings:{},facilities:{}},players:{},injuries:{},schedule:[],clubs:{u:{reports:[]}}} as unknown as LeagueState);
const next=(s:LeagueState)=>{s.year=2031;s.phase='regular';s.offseason=null;s.schedule=[{date:'2031-04-01'},{date:'2031-09-30'}] as any;};
afterEach(()=>{gate.enabled=true;setEra(null);});
it('keeps disabled and old saves unchanged',()=>{
 const s=state(),before=JSON.stringify(s);gate.enabled=false;
 expect(investmentEffect(s,'fanInterest')).toBe(0);expect(investmentReport(s,2030)).toBeUndefined();expect(investmentProblem(s,'clubJet')).toBe('disabled');
 observeClubInsurance(s,'2030-11-01');settleInvestments(s,2030);expect(JSON.stringify(s)).toBe(before);
 expect(validInvestments(undefined)).toBe(true);expect(validClubInsurance(undefined)).toBe(true);
});
it.each(['kbo','npb','mlb'] as const)('buys each available project once with %s currency and capital accounting',league=>{
 const restore=league==='kbo'?()=>{}:registerProfileForTest(league==='npb'?NPB_PROFILE:MLB_PROFILE);
 try{withEra({league,era:0},()=>{
  const s=state();for(const d of AVAILABLE_INVESTMENTS)buyInvestment(s,d.id);
  expect(AVAILABLE_INVESTMENTS).toHaveLength(23);expect(investmentProblem(s,'rainCover')).toBe('disabled');
  expect(s.user!.fund).toBeCloseTo(1e9-AVAILABLE_INVESTMENTS.reduce((n,d)=>n+contentMoney(d.cost),0),5);
  expect(s.user!.ledger.every(r=>r.capital)).toBe(true);expect(validInvestments(s.user!.investments)).toBe(true);
  const before=JSON.stringify(s);expect(()=>buyInvestment(s,'clubJet')).toThrow();expect(JSON.stringify(s)).toBe(before);
 });}finally{restore();}
});
it('settles a paid event once and never renews it for free',()=>{
 const s=state();buyInvestment(s,'jerseyDrop');buyInvestment(s,'concert');next(s);
 const return1=investmentVariable(s,2031,100,100),copy=structuredClone(s);expect(investmentVariable(copy,2031,100,100)).toBe(return1);
 expect(return1).toBeGreaterThanOrEqual(40000);expect(return1).toBeLessThanOrEqual(290000);
 const cash=s.user!.fund;settleInvestments(s,2031);settleInvestments(s,2031);expect(s.user!.investmentSettlements).toHaveLength(1);expect(s.user!.fund).toBe(cash);
 expect(investmentReport(s,2031)?.income).toBe(return1);expect(investmentVariable(s,2032,100,100)).toBe(0);
 expect(investmentEventGoodwill(s,2031)).toBe(1);expect(investmentEventGoodwill(s,2032)).toBe(1);
 s.year=2032;expect(investmentProblem(s,'jerseyDrop')).toBeNull();buyInvestment(s,'jerseyDrop');expect(s.user!.investments).toHaveLength(3);
});
it('keeps lead times and scheduled cancellation, with no refund or duplicate fee',()=>{
 const s=state();buyInvestment(s,'youthField');buyInvestment(s,'medicalPartner');next(s);
 expect(investmentEffect(s,'goodwill')).toBe(0);expect(investmentEffect(s,'injury.length')).toBe(-.06);
 s.phase='offseason';s.offseason={year:2031} as any;const cash=s.user!.fund;cancelInvestment(s,'medicalPartner');
 expect(s.user!.fund).toBe(cash);expect(investmentEffect(s,'injury.length','u',2031)).toBe(-.06);expect(investmentEffect(s,'injury.length','u',2032)).toBe(0);
 expect(investmentEffect(s,'goodwill','u',2032)).toBe(6);expect(investmentAnnual(s,2032).upkeep).toBe(10000);
});
it('replaces charter flights and caps combined road relief',()=>{
 const s=state();buyInvestment(s,'clubJet');buyInvestment(s,'clubBuses');next(s);s.user!.spending={charter:2031};
 expect(charterShare(s,'u')).toBe(.5);expect(charterShare(s,'ai')).toBe(0);expect(checkSpend(s,'charter')).not.toBeNull();
});
it('requires 60 elapsed days, covers from day one, and does not pay twice',()=>{
 const s=state();buyInvestment(s,'injuryCover');next(s);
 s.players.p={id:'p',teamId:'u',contract:{salaries:[{season:2031,amount:18300}]}} as any;
 s.injuries.p={until:'2031-07-31',days:121,onList:true};
 observeClubInsurance(s,'2031-04-01');observeClubInsurance(s,'2031-05-30');expect(s.user!.investmentInsurance!.injuries[0]!.days).toBe(59);expect(insuranceDue(s,2031)).toBe(0);
 observeClubInsurance(s,'2031-05-31');expect(insuranceDue(s,2031)).toBe(3000);expect(closeInsurance(s,2031)).toBe(3000);expect(closeInsurance(s,2031)).toBe(0);
 observeClubInsurance(s,'2031-06-01');expect(insuranceDue(s,2031)).toBe(50);expect(validClubInsurance(s.user!.investmentInsurance)).toBe(true);
});
it('does not cover earlier injuries or another club salary',()=>{
 const s=state();buyInvestment(s,'injuryCover');next(s);s.players.p={id:'p',teamId:'u',contract:{salaries:[{season:2031,amount:18300}]}} as any;
 s.injuries.p={until:'2031-06-01',days:250,onList:true};observeClubInsurance(s,'2031-04-01');expect(s.user!.investmentInsurance!.injuries).toHaveLength(0);
 s.injuries.p={until:'2031-07-31',days:121,onList:true};observeClubInsurance(s,'2031-04-02');s.players.p!.teamId='elsewhere';observeClubInsurance(s,'2031-06-01');expect(insuranceDue(s,2031)).toBeLessThanOrEqual(50);
});
it('reimburses only actual repair spending up to the damaged level',()=>{
 const s=state();buyInvestment(s,'propertyCover');next(s);noteInsuredDamage(s,'2031-07-01',0,'premium',1,100000);
 expect(insuranceDue(s,2031)).toBe(0);noteInsuredRestoration(s,'premium',2,200000);expect(insuranceDue(s,2031)).toBe(0);
 noteInsuredRestoration(s,'premium',1,120000);expect(closeInsurance(s,2031)).toBe(90000);expect(closeInsurance(s,2031)).toBe(0);
 noteInsuredRestoration(s,'premium',1,100000);expect(insuranceDue(s,2031)).toBe(0);
 noteInsuredDamage(s,'2031-08-01',1000);noteInsuredDamage(s,'2031-08-01',1000);expect(insuranceDue(s,2031)).toBe(900);
});
it('routes annual fixed income and fees through twelve C-month installments without extra support',()=>{
 const base={plan:'standard' as const,phase:'major' as const},plan={...base,content:{maintenance:0,training:0,sponsorShare:0,merchShare:0,investment:{fixed:123.456,upkeep:99.999}}};
 let income=0,fees=0;
 for(let m=1;m<=12;m++){
  const date=new Date(Date.UTC(2031,m,0)).toISOString().slice(0,10),row=profileMonthlyFixedCash(date,plan);income+=row['investment-income']??0;fees+=row['investment-upkeep']??0;
  expect(row.support).toBe(profileMonthlyFixedCash(date,base).support);
 }
 expect(income).toBe(12345600);expect(fees).toBe(9999900);
});

it('pays MLB injury cover only for player-attributed P15 receipts and our salary share',()=>{
 const s=state();buyInvestment(s,'injuryCover');next(s);
 s.user!.investmentInsurance={injuries:[{playerId:'p',from:'2031-04-02',until:'2031-08-01',observedThrough:'2031-06-01',days:61,salary:[],reimbursed:0}],damage:[]};
 const segment={from:'2031-04-01',through:'2031-06-01',cost:'major',dailyNative:100,assignment:{teamId:'u',employment:'injured'}};
 s.profileCash={payroll:{2031:{openedOn:'2031-01-01',players:{p:{segments:[segment]}},batches:{one:{id:'one',clubId:'u',cost:'major',dueOn:'2031-04-15',players:[{playerId:'p',amountCents:150000000}]},two:{id:'two',clubId:'u',cost:'major',dueOn:'2031-04-30',players:[{playerId:'p',amountCents:150000000}]}}}},cash:{operations:{one:{status:'paid'},two:{status:'unpaid'}}}} as any;
 expect(insuranceDue(s,2031)).toBe(700);
 (segment as any).allocations=[{clubId:'u',dailyNative:40},{clubId:'other',dailyNative:60}];expect(insuranceDue(s,2031)).toBe(280);
});

it('rejects overlapping assets and impossible dates and prevents same-winter cancellation rebuy',()=>{
 const s=state();buyInvestment(s,'medicalPartner');cancelInvestment(s,'medicalPartner');expect(investmentProblem(s,'medicalPartner')).toBe('owned');expect(validInvestments(s.user!.investments)).toBe(true);
 const row={id:'clubJet',since:2030,readyIn:2030,boughtOn:'2030-11-01'};
 expect(validInvestments([row,{...row,since:2031,readyIn:2031}])).toBe(false);
 expect(validInvestments([{...row,boughtOn:'2030-02-30'}])).toBe(false);
});
it('waits for a recorded storm repair obligation to be paid before reimbursement',()=>{
 const s=state();buyInvestment(s,'propertyCover');next(s);s.profileCash={cash:{operations:{repair:{status:'unpaid'}}}} as any;
 noteInsuredDamage(s,'2031-07-01',1000,undefined,undefined,0,'repair');expect(closeInsurance(s,2031)).toBe(0);
 (s.profileCash!.cash.operations.repair as any).status='paid';expect(closeInsurance(s,2031)).toBe(900);expect(closeInsurance(s,2031)).toBe(0);
});

import {loadSave} from './helpers';
import {settleFinances} from '../src/league/finance';
import {createProfileCashRuntime} from '../src/league/profile-cash-runtime';
import {profileNativeToCashCents,profileCashToNative} from '../src/league/profile-cash-book';
it.each(['kbo','npb'] as const)('settles %s investment income and upkeep once through the existing annual operating account',league=>{
 const restore=league==='npb'?registerProfileForTest(NPB_PROFILE):()=>{};
 try{const base=loadSave('2.0.83');base.league=league;setEra(base);base.user!.independent=base.year;base.user!.fund=1e9;base.phase='offseason';base.offseason={year:base.year} as any;
 const owned=structuredClone(base);buyInvestment(owned,'solarRoof');buyInvestment(owned,'jerseyDrop');
 for(const s of [base,owned]){s.year++;s.phase='regular';s.offseason=null;s.user!.seasonSupport=undefined;s.gate={[s.user!.teamId]:{games:10,fans:100000,sellouts:0,revenue:100000}};}
 const investment=investmentReport(owned,owned.year)!;const beforeDelta=owned.user!.fund-base.user!.fund;
 settleFinances(base,base.year);settleFinances(owned,owned.year);
 expect(owned.user!.fund-base.user!.fund-beforeDelta).toBeCloseTo(investment.income-investment.upkeep,4);
 const r=owned.clubs![owned.user!.teamId]!.reports.at(-1)!;expect(r.revenue.investment).toBe(investment.income);expect(r.expenses.investment).toBe(investment.upkeep);
 const cash=owned.user!.fund;settleInvestments(owned,owned.year);expect(owned.user!.fund).toBe(cash);
 }finally{restore();}
});
it('settles MLB event proceeds through actual cash once and preserves the fund mirror',()=>{
 const restore=registerProfileForTest(MLB_PROFILE);try{
 const s=state();s.league='mlb';setEra(s);s.profileCalendar={year:2030,date:'2030-11-01',completed:[]};
 s.profileCash=createProfileCashRuntime('invest-cash','2030-11-01',[{id:'opening-u',clubId:'u',openedOn:'2030-11-01',amountCents:profileNativeToCashCents(s.user!.fund),source:{kind:'owner-operating-capital',plan:'standard',evidenceRef:'test'}}]);
 s.user!.independent=s.year;buyInvestment(s,'solarRoof');buyInvestment(s,'jerseyDrop');buyInvestment(s,'concert');next(s);s.profileCalendar={year:2031,date:'2031-10-31',completed:[]};
 const before=s.user!.fund,expected=investmentReport(s,2031)!.income-investmentAnnual(s,2031).fixed;settleInvestments(s,2031);
 expect(s.user!.fund-before).toBeCloseTo(expected,5);expect(s.user!.fund).toBe(profileCashToNative(s.profileCash.cash.clubs.u!.balanceCents));
 const settled=s.user!.fund;settleInvestments(s,2031);expect(s.user!.fund).toBe(settled);expect(s.user!.investmentSettlements).toHaveLength(1);
 }finally{restore();}
});
