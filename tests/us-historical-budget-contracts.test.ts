import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {prepareUSHistoricalBudgetContracts,openUSHistoricalBudgetMarkets} from '../src/leagues/us/historical-budget-contracts';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {Player} from '../src/model/types';
let source:Player;
beforeAll(()=>{source=developmentClass('historical-budget',2026,0)[0]!;});
function fixture():USPersonnel {
 const s:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{club:[],other:[]},reserve40:{club:[],other:[]}};
 for(const [id,grade] of [['guaranteed',50],['high',60],['low',40]] as const){
  const p=structuredClone(source);p.id=id;p.teamId='club';p.status='active';p.contract=null;p.proSince=2026;p.birthday='2005-01-01';p.scouting.current=grade;p.scouting.futureValue=grade;
  const identity=createUSIdentity('budget',id);applyUSIdentity(p,identity);s.players[id]=p;s.identities[id]=identity;s.careers[id]={signedAge:21,professionalSeasons:[],professionalExperienceSeasons:[2026],majorContractStartYears:[2026],service:[{year:2026,days:0,basis:'recorded'}],hasMajorExperience:false,continuousClubSince:2026};
  s.contracts[id]={clubId:'club',kind:'major',signedYear:2026,majorSalaryGuaranteed:id==='guaranteed',salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:63600},...(id==='guaranteed'?[{year:2027,majorUSD:124000000,minorWeeklyUSD:0,minorAnnualUSD:63600}]:[])],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};s.rights.club!.push(id);s.reserve40.club!.push(id);
 }return s;
}
const input={seed:'budget-history',openingDate:'2026-11-10',cashByClub:{club:70000000,other:70000000},minorWeeklyById:{guaranteed:1250,high:1250,low:1250}};
it('keeps guaranteed money and tenders controlled players by public value within the approved CPU budget',()=>{
 const s=fixture(),before=JSON.stringify(s),p=prepareUSHistoricalBudgetContracts(s,emptyUSAnnualContractBook(),2026,input);
 expect(p.session.decisions.guaranteed!.action).toBe('keep');expect(p.session.decisions.high!.action).toBe('renew');expect(p.session.decisions.low!.action).toBe('nonTender');expect(p.budgets.club!.committedPayroll['2027']).toBe(124780000);expect(p.decisions.find(d=>d.id==='low')!.reason).toBe('budgetNonTender');expect(JSON.stringify(s)).toBe(before);
});
it('records existing over-budget commitments instead of forgiving them or creating debt',()=>{
 const s=fixture();s.contracts.guaranteed!.salaries[1]!.majorUSD=126000000;
 const p=prepareUSHistoricalBudgetContracts(s,emptyUSAnnualContractBook(),2026,input);expect(p.needs).toEqual([{clubId:'club',kind:'existingCommitmentsExceedBudget',year:2027,committedUSD:126000000,limitUSD:125000000}]);expect(p.session.decisions.high!.action).toBe('nonTender');expect(p.personnel.contracts.guaranteed!.salaries[1]!.majorUSD).toBe(126000000);
});
it('opens both CPU-only markets with the same approved cash and explicit minor reservations',()=>{
 const p=prepareUSHistoricalBudgetContracts(fixture(),emptyUSAnnualContractBook(),2026,input),calendars=Object.fromEntries(['club','other'].map(c=>[c,Object.fromEntries([2027,2028].map(year=>[String(year),createT0MinorPayrollCalendar(year,`${year}-03-26`,{AAA:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},AA:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},'High-A':{opening:`${year}-04-01`,lastGame:`${year}-09-20`},A:{opening:`${year}-04-01`,lastGame:`${year}-09-20`},Rookie:{opening:`${year}-06-01`,lastGame:`${year}-08-31`}})]))]));
 const out=openUSHistoricalBudgetMarkets(p,{compensation:{low:{club:{status:'clear'},other:{status:'clear'}}},targetLevels:{},calendars,minorCommittedPayroll:{club:{2027:1000000,2028:0},other:{2027:0,2028:0}}});
 expect(out.personnel.players.low!.status).toBe('freeAgent');expect(out.session.market!.cpuOnly).toBe(true);expect(out.session.minorMarket!.cpuOnly).toBe(true);expect(out.session.market!.budgets.club!.cashUSD).toBe(out.session.minorMarket!.budgets.club!.cashUSD);expect(out.session.minorMarket!.budgets.club!.annualLimitUSD).toBe(15000000);
});
