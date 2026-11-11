import {limitedClubIncome,addsClubIncome} from './club-scenario-limits';
import { k } from '../i18n';
import { hashUnit } from '../draftroom';
import { clubContentEnabled } from '../content/flags';
import { contentMoney } from '../content/money';
import { INVESTMENTS, investmentDef, dividendFor, type Investment } from '../content/finance/investments';
import { payProfileUserExpense, profileUserSpendingCash } from './profile-user-payment';
import { profileAcquisitionDate } from './profile-calendar';
import type { LeagueState } from './state';

/** One paid project, not an automatically repeated event. Dates use the game's existing calendar. */
export interface ClubInvestment {
  id:string; since:number; readyIn:number; boughtOn:string; count?:number; until?:number;
}
export interface InvestmentSettlement { year:number; income:number; insurance:number; upkeep:number }
export const AVAILABLE_INVESTMENTS=INVESTMENTS.filter(d=>d.id!=='rainCover');
export type InvestmentEffect=keyof NonNullable<Investment['returns']['effects']>;
export const investmentSeason=(s:LeagueState)=>s.phase==='offseason'?(s.offseason?.year??s.year)+1:s.year;
export const investmentActive=(row:ClubInvestment,year:number)=>row.readyIn<=year&&(row.until===undefined||year<=row.until)&&(!investmentDef(row.id).repeatable||row.readyIn===year);
export function investmentsFor(s:LeagueState,year=s.year,teamId=s.user?.teamId):ClubInvestment[]{
  return clubContentEnabled()&&teamId===s.user?.teamId?(s.user?.investments??[]).filter(row=>investmentActive(row,year)):[];
}
const cache=new WeakMap<ClubInvestment[],{year:number;effects:Partial<Record<InvestmentEffect,number>>}>();
export function investmentEffect(s:LeagueState,key:InvestmentEffect,teamId=s.user?.teamId,year=s.year):number{
  if(!clubContentEnabled()||teamId!==s.user?.teamId||!s.user?.investments)return 0;
  const rows=s.user.investments,old=cache.get(rows);if(old?.year===year)return old.effects[key]??0;
  const effects:Partial<Record<InvestmentEffect,number>>={};
  for(const row of rows)if(investmentActive(row,year))for(const [key,value] of Object.entries(investmentDef(row.id).returns.effects??{})){
    // An event contributes goodwill once through the city book, never annually as an asset.
    if(investmentDef(row.id).repeatable&&key==='goodwill')continue;
    effects[key as InvestmentEffect]=(effects[key as InvestmentEffect]??0)+value;
  }
  cache.set(rows,{year,effects});return effects[key]??0;
}
export function investmentRevenueShare(s:LeagueState,key:'gate'|'merch'|'concessions'|'sponsor'|'broadcast',teamId=s.user?.teamId,year=s.year):number{
  return investmentsFor(s,year,teamId).reduce((n,row)=>n+(investmentDef(row.id).returns.revenue?.[key]??0),0);
}
export const hasClubJet=(s:LeagueState,year=s.year)=>investmentsFor(s,year).some(r=>r.id==='clubJet');
export function investmentAnnual(s:LeagueState,year=s.year,teamId=s.user?.teamId){
  let fixed=0,upkeep=0;
  for(const row of investmentsFor(s,year,teamId)){const d=investmentDef(row.id);fixed+=contentMoney(d.returns.fixed??0);upkeep+=contentMoney(d.upkeep);}
  return {fixed,upkeep};
}
export function investmentVariable(s:LeagueState,year:number,attendance:number,lastAttendance:number):number{
  let amount=0;
  for(const row of investmentsFor(s,year)){
    const d=investmentDef(row.id),r=d.returns;
    amount+=contentMoney(dividendFor(r.dividend??0,attendance,lastAttendance));
    if(r.random)amount+=contentMoney(Math.round(r.random.low+(r.random.high-r.random.low)*hashUnit(`${s.seed}|club-content:investment:${s.user!.teamId}:${row.id}:${row.since}:${row.count??1}`)));
  }
  return amount;
}
export function investmentProblem(s:LeagueState,id:string):string|null{
  if(!clubContentEnabled()||!s.user||!AVAILABLE_INVESTMENTS.some(d=>d.id===id))return 'disabled';
  const d=investmentDef(id),year=investmentSeason(s),rows=s.user.investments??[];
  if(limitedClubIncome(s)&&(d.returns.fixed||d.returns.dividend||d.returns.random||d.returns.revenue||addsClubIncome(d.returns.effects??{})))return 'scenario';
  if(s.phase!=='offseason'&&!d.repeatable)return 'winter';
  if(d.needs==='independent'&&!s.user.independent)return 'independent';
  if(rows.some(r=>r.id===id&&(d.repeatable?r.readyIn===year:r.since===year||r.until===undefined||r.until>=year)))return 'owned';
  // Premiums and ongoing fees remain obligations on the league's normal calendar.
  if(profileUserSpendingCash(s)<contentMoney(d.cost+d.upkeep))return 'cash';
  return null;
}
export function investmentReason(problem:string):string{
  if(problem==='scenario')return k('port.content.scenario.incomeLocked');
  if(problem==='winter')return k('port.content.campus.blockWinter');
  if(problem==='cash')return k('port.content.campus.blockCash');
  if(problem==='independent')return k('port.content.invest.ui.independent');
  if(problem==='owned')return k('port.content.invest.ui.owned');
  return k('port.content.invest.ui.unavailable');
}
export function buyInvestment(s:LeagueState,id:string):void{
  const problem=investmentProblem(s,id);if(problem)throw Error(investmentReason(problem));
  const u=s.user!,d=investmentDef(id),year=investmentSeason(s),cost=contentMoney(d.cost);
  const readyIn=year+Math.max(0,d.lead-1),label=k('port.content.invest.ui.purchase',{name:d.label});
  if(cost&&!payProfileUserExpense(s,cost,'investment-capital',`investment:${id}:${year}`))u.fund-=cost;
  u.ledger.push({year:s.offseason?.year??s.year,label,amount:-cost,capital:true});
  const count=(u.investments??[]).filter(r=>r.id===id).length+1;
  u.investments=[...u.investments??[],{id,since:year,readyIn,boughtOn:profileAcquisitionDate(s),...(d.repeatable?{count}: {})}];
  (u.log??=[]).push({year:s.year,text:label});
}
export function cancelInvestment(s:LeagueState,id:string):void{
  if(!clubContentEnabled()||!s.user||s.phase!=='offseason')throw Error(investmentReason('winter'));
  const d=investmentDef(id);if(!['subscription','insurance'].includes(d.kind))throw Error(investmentReason('unavailable'));
  const year=investmentSeason(s)-1;
  if(!(s.user.investments??[]).some(r=>r.id===id&&r.until===undefined))throw Error(investmentReason('unavailable'));
  s.user.investments=s.user.investments!.map(r=>r.id===id&&r.until===undefined?{...r,until:Math.max(year,r.readyIn-1)}:r);
  (s.user.log??=[]).push({year,text:k('port.content.invest.ui.cancellation',{name:d.label,year:year+1})});
}
export function validInvestments(value:unknown):boolean{
  if(value===undefined)return true;if(!Array.isArray(value)||value.length>10000)return false;
  const keys=new Set<string>(),intervals=new Map<string,[number,number][]>();
  const date=(x:unknown)=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
  return value.every(row=>{
    if(!row||typeof row!=='object'||!AVAILABLE_INVESTMENTS.some(d=>d.id===row.id)||!Number.isInteger(row.since)||row.since<1800||row.since>9999||
      !Number.isInteger(row.readyIn)||row.readyIn<row.since||row.readyIn>row.since+2||!date(row.boughtOn)||
      (row.until!==undefined&&(!Number.isInteger(row.until)||row.until<row.since-1||row.until>9999))||(row.count!==undefined&&(!Number.isInteger(row.count)||row.count<1)))return false;
    const key=`${row.id}:${row.since}`;if(keys.has(key))return false;keys.add(key);
    if(!investmentDef(row.id).repeatable&&row.until!==row.readyIn-1){
      const spans=intervals.get(row.id)??[],end=row.until??9999;if(spans.some(([a,b])=>a<=end&&row.readyIn<=b))return false;
      spans.push([row.readyIn,end]);intervals.set(row.id,spans);
    }return true;
  });
}

export function validInvestmentSettlements(value:unknown):boolean{
 if(value===undefined)return true;if(!Array.isArray(value)||value.length>8200)return false;
 const years=new Set<number>();return value.every(r=>{
  if(!r||!Number.isInteger(r.year)||r.year<1800||r.year>9999||years.has(r.year)||!['income','insurance','upkeep'].every(key=>typeof r[key]==='number'&&Number.isFinite(r[key])&&r[key]>=0))return false;
  years.add(r.year);return true;
 });
}
export function investmentEventGoodwill(s:LeagueState,year=s.year):number{
 return clubContentEnabled()?(s.user?.investments??[]).filter(r=>r.readyIn<=year&&investmentDef(r.id).repeatable).reduce((n,r)=>n+(investmentDef(r.id).returns.effects?.goodwill??0),0):0;
}
