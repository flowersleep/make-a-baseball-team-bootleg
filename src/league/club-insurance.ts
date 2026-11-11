import { clubContentEnabled } from '../content/flags';
import { investmentActive } from './club-investments';
import { addCalendarDays } from './profile-calendar';
import { salaryIn } from './contracts';
import { profileCashToNative,profileCashReceipt } from './profile-cash-book';
import type { FacilityKind, LeagueState } from './state';

export interface InjuryClaim {
  playerId:string; from:string; until:string; observedThrough:string; days:number;
  /** Annual-pay leagues: allocation of existing base salary to actually elapsed absence. */
  salary:{year:number;amount:number}[];
  /** Cash already reimbursed; eligibility can cross a year without paying it twice. */
  reimbursed:number;
  /** The manager stopped observing this club on this date. */
  closedOn?:string;
}
export interface DamageClaim {id:string;date:string;kind?:FacilityKind;level?:number;remaining:number;spent:number;reimbursed:number;paidRef?:string}
export interface ClubInsurance {through?:string;acceptFrom?:string;injuries:InjuryClaim[];damage:DamageClaim[]}
const days=(a:string,b:string)=>Math.max(0,Math.round((Date.parse(b)-Date.parse(a))/86400000)+1);
function covered(s:LeagueState,id:string,date:string):boolean{
  return clubContentEnabled()&&(s.user?.investments??[]).some(row=>row.id===id&&row.boughtOn<=date&&investmentActive(row,Number(date.slice(0,4))));
}
const bookOf=(s:LeagueState)=>s.user!.investmentInsurance??={injuries:[],damage:[]};

/** Observe only elapsed time. Never treat the initially predicted layoff as completed absence. */
export function observeClubInsurance(s:LeagueState,date:string):void{
  if(!clubContentEnabled()||!s.user||!(s.user.investments??[]).some(r=>r.id==='injuryCover'))return;
  const b=bookOf(s),u=s.user;if(b.through&&date<b.through)return;
  for(const [id,inj] of Object.entries(s.injuries)){
    if(inj.dtd||s.players[id]?.teamId!==u.teamId)continue;
    const onset=addCalendarDays(inj.until,-inj.days),from=addCalendarDays(onset,1);
    if(b.acceptFrom&&onset<b.acceptFrom||!covered(s,'injuryCover',onset)||b.injuries.some(c=>c.playerId===id&&c.from===from))continue;
    b.injuries.push({playerId:id,from,until:inj.until,observedThrough:onset,days:0,salary:[],reimbursed:0});
  }
  if(b.through===date)return;
  for(const c of b.injuries){
    const end=[date,addCalendarDays(c.until,-1),...(c.closedOn?[c.closedOn]:[])].sort()[0]!,start=[c.from,addCalendarDays(c.observedThrough,1)].sort().at(-1)!;
    if(end<start)continue;
    c.days+=days(start,end);c.observedThrough=end;
    const p=s.players[c.playerId];if(s.profileCash||p?.teamId!==u.teamId||!p.contract)continue;
    // KBO/NPB settle annual base salary on the baseball year. Only its actual season interval is allocated.
    const first=s.schedule[0]?.date,last=s.schedule.at(-1)?.date;if(!first||!last)continue;
    const lo=[start,first].sort().at(-1)!,hi=[end,last].sort()[0]!;
    if(hi<lo)continue;
    const year=Number(lo.slice(0,4)),n=days(lo,hi);if(!covered(s,'injuryCover',lo))continue;
    const row=c.salary.find(r=>r.year===year)??(()=>{const r={year,amount:0};c.salary.push(r);return r;})();
    row.amount+=salaryIn(p,year)*n/days(first,last);
  }
  b.through=date;
}

/** P15 receipt plus its original accrual interval; unpaid obligations cannot generate insurance income. */
function paidMajorInjurySalary(s:LeagueState,c:InjuryClaim):number{
  const runtime=s.profileCash!,clubId=s.user!.teamId;let amount=0;
  for(const book of Object.values(runtime.payroll)){
    const player=book.players[c.playerId];if(!player)continue;
    const batches=Object.values(book.batches).filter(b=>b.clubId===clubId).sort((a,b)=>a.dueOn.localeCompare(b.dueOn));
    const previous:Partial<Record<'major'|'minor',string>>={};
    for(const batch of batches){
      const from=previous[batch.cost]?addCalendarDays(previous[batch.cost]!,1):book.openedOn;previous[batch.cost]=batch.dueOn;
      const paid=profileCashReceipt(runtime.cash,batch.id);if(paid?.status!=='paid')continue;
      const attribution=batch.players.find(row=>row.playerId===c.playerId);if(!attribution)continue;
      let coveredPay=0;
      for(const segment of player.segments){
        if(segment.cost!==batch.cost||segment.assignment.employment!=='injured')continue;
        const lo=[from,segment.from,c.from].sort().at(-1)!,hi=[batch.dueOn,segment.through,c.observedThrough,addCalendarDays(c.until,-1),...(c.closedOn?[c.closedOn]:[])].sort()[0]!;
        if(hi<lo||!covered(s,'injuryCover',lo))continue;
        const daily=segment.allocations?segment.allocations.filter(a=>a.clubId===clubId).reduce((n,a)=>n+a.dailyNative,0):segment.assignment.teamId===clubId?segment.dailyNative:0;
        coveredPay+=daily*days(lo,hi);
      }
      amount+=Math.min(profileCashToNative(attribution.amountCents),coveredPay);
    }
  }
  return amount;
}
export function insuranceDue(s:LeagueState,year:number):number{
  if(!clubContentEnabled()||!s.user?.investmentInsurance)return 0;
  let amount=0;
  for(const c of s.user.investmentInsurance.injuries){
    if(c.days<60)continue;
    const paid=s.profileCash?paidMajorInjurySalary(s,c):c.salary.filter(r=>r.year<=year).reduce((n,r)=>n+r.amount,0);
    amount+=Math.max(0,Math.round(paid*.5)-c.reimbursed);
  }
  for(const c of s.user.investmentInsurance.damage)if(!c.paidRef||s.profileCash&&profileCashReceipt(s.profileCash.cash,c.paidRef)?.status==='paid')amount+=Math.max(0,Math.round(c.spent*.9)-c.reimbursed);
  return amount;
}
export function closeInsurance(s:LeagueState,year:number):number{
  const due=insuranceDue(s,year);if(!s.user?.investmentInsurance)return due;
  for(const c of s.user.investmentInsurance.injuries)if(c.days>=60){
    const paid=s.profileCash?paidMajorInjurySalary(s,c):c.salary.filter(r=>r.year<=year).reduce((n,r)=>n+r.amount,0);
    c.reimbursed=Math.max(c.reimbursed,Math.round(paid*.5));
  }
  for(const c of s.user.investmentInsurance.damage)if(!c.paidRef||s.profileCash&&profileCashReceipt(s.profileCash.cash,c.paidRef)?.status==='paid')c.reimbursed=Math.max(c.reimbursed,Math.round(c.spent*.9));
  return due;
}
export function noteInsuredDamage(s:LeagueState,date:string,spent:number,kind?:FacilityKind,level?:number,restoreCost=0,paidRef?:string):void{
  if(!covered(s,'propertyCover',date))return;
  const b=bookOf(s),id=`${date}:${kind??'repair'}`;if(b.damage.some(r=>r.id===id))return;
  b.damage.push({id,date,...(kind?{kind,level}:{}),remaining:restoreCost,spent,reimbursed:0,...(paidRef?{paidRef}:{})});
}
/** A paid restoration is eligible only up to the recorded damaged level and its original price. */
export function noteInsuredRestoration(s:LeagueState,kind:FacilityKind,level:number,paid:number):void{
  if(!clubContentEnabled()||!s.user?.investmentInsurance)return;
  let left=paid;
  for(const row of s.user.investmentInsurance.damage){
    if(row.kind!==kind||row.level!==level||!row.remaining||left<=0)continue;
    const accepted=Math.min(left,row.remaining);row.remaining-=accepted;row.spent+=accepted;left-=accepted;
  }
}
export function validClubInsurance(value:unknown):boolean{
  if(value===undefined)return true;const b=value as ClubInsurance;
  const date=(x:unknown)=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
  const cash=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  if(!b||!Array.isArray(b.injuries)||!Array.isArray(b.damage)||b.injuries.length>10000||b.damage.length>10000||b.through!==undefined&&!date(b.through)||b.acceptFrom!==undefined&&!date(b.acceptFrom))return false;
  return b.injuries.every(c=>c&&typeof c.playerId==='string'&&date(c.from)&&date(c.until)&&date(c.observedThrough)&&(c.closedOn===undefined||date(c.closedOn))&&c.until>c.from&&Number.isInteger(c.days)&&c.days>=0&&cash(c.reimbursed)&&Array.isArray(c.salary)&&c.salary.every(r=>Number.isInteger(r.year)&&cash(r.amount)))&&
    b.damage.every(c=>c&&typeof c.id==='string'&&date(c.date)&&cash(c.remaining)&&cash(c.spent)&&cash(c.reimbursed)&&(c.paidRef===undefined||typeof c.paidRef==='string')&&(c.kind===undefined||['premium','scoreboard','turf','concessions','indoor','gym','rehab','analytics','futuresPark','dorm','remodel'].includes(c.kind)&&Number.isInteger(c.level)&&c.level!>0&&c.level!<=3));
}
