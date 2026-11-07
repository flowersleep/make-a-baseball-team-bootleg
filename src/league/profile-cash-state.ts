import type { ClubReport,LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { openProfileCashAccount,profileNativeToCashCents,profileCashToNative,assertProfileCashMirror,type ProfileCashOpening } from './profile-cash-book';
import { createProfileCashRuntime,closeProfileCashDay,applyProfileRuntimePayment,runtimeAcquisitionCash } from './profile-cash-runtime';
import { createProfileMajorPayCalendar } from './profile-major-payroll';
import type { ProfilePayrollObservation } from './profile-payroll-accrual';
import { requireProfileContractTerm } from './profile-contract-term';
import { profileFinanceBookProblem,profileFastFinanceBounds } from './profile-finance-validation';
import { profileCashDate,type ProfileCashOperatingPlan } from './profile-cash-calendar';
import { recordProfileBasePay } from './profile-service-contracts';
import { MLB_FOUNDING_BUDGETS } from '../rules/profiles/mlb-founding';
import { addCalendarDays } from './profile-calendar';
import { syncProfileDraftFeePayments } from './profile-mlb-draft-cash';

/** One explicit boundary, invoked before the first actual civil date. It cannot reconstruct
 * January ownership from a February roster or repair an already-progressed save. */
export function openProfileActualCash(s:LeagueState,date:string):void {
  const profile=profileOf(s.league ?? 'kbo');if(!profile.serviceArbitration) return;
  const bounds=profileFastFinanceBounds(s.era ?? 0),openingDate=`${bounds.lastFastYear+1}-01-01`;
  if(date!==openingDate || s.profileCalendar && s.profileCalendar.date>date) throw new Error('Actual cash must open at its observed history boundary');
  if(s.profileCash) {
    if(s.profileCash.openedOn!==date) throw new Error('Conflicting actual cash origin');
    return;
  }
  const estimate=s.profileFinanceEstimates;
  const error=profileFinanceBookProblem(estimate,{profile,...bounds,latestYear:bounds.lastFastYear,clubIds:Object.keys(profile.founding!.baseLeagues),requireClosures:true,players:s.players});
  if(error || !estimate || !estimate.fastClosures?.some(row=>row.year===bounds.lastFastYear)) throw new Error(error ?? 'Actual cash requires completed F-est');
  const openings:ProfileCashOpening[]=estimate.origin.clubIds.map(clubId=>{
    const last=estimate.seasons.find(row=>row.year===bounds.lastFastYear && row.clubId===clubId);
    if(!last) throw new Error('Missing F-est closing club');
    const amountCents=profileNativeToCashCents(last.closingCash),evidenceRef=`F-est:${bounds.lastFastYear}:${clubId}`;
    return {id:`actual-opening:${clubId}`,clubId,openedOn:date,amountCents,source:{kind:'F-est-carryover',evidenceRef,
      estimate:{basis:'F-est',throughYear:bounds.lastFastYear,closingCashCents:amountCents,evidenceRef}}};
  });
  s.profileCash=createProfileCashRuntime(`actual:${s.seed}`,date,openings);
}

export function profileCashOperatingPlans(s:LeagueState,date:string):Record<string,ProfileCashOperatingPlan> {
  const year=profileCashDate(date).year,plans:Record<string,ProfileCashOperatingPlan>={};
  for(const team of s.teams) {
    const expansion=team.id===s.user?.teamId || team.id===s.twelve?.teamId;
    const plan=expansion?s.user?.settings.financePlan ?? 'standard':'standard';
    const first=expansion?s.user!.firstTeamYear:team.firstTeamFrom ?? -Infinity;
    const opening=s.profileCash?.cash.clubs[team.id]?.opening.openedOn;
    const founding=expansion && opening?.startsWith(`${year}-`);
    plans[team.id]={plan,phase:founding?'founding':year<first?'preparation':'major',...(founding?{startedOn:opening}: {})};
  }
  return plans;
}

/** Owner operating capital is separate from the existing owner-funded entry fee evidence. */
export function openProfileFoundingCash(s: LeagueState, date: string): void {
  const runtime = s.profileCash;
  if (!runtime) return;
  if (!s.user || !s.twelve || !runtime.through || addCalendarDays(runtime.through, 1) !== date) {
    throw new Error('Expansion operating cash requires both clubs and the open founding day');
  }
  const plan = s.user.settings.financePlan ?? 'standard';
  const clubs = { ...runtime.cash.clubs };
  const staged = { ...runtime.cash, clubs };
  const openings = [
    { clubId: s.user.teamId, native: s.user.fund },
    { clubId: s.twelve.teamId, native: MLB_FOUNDING_BUDGETS[plan].fund },
  ];
  for (const { clubId, native } of openings) {
    openProfileCashAccount(staged, {
      id: `actual-opening:${clubId}`, clubId, openedOn: date,
      amountCents: profileNativeToCashCents(native),
      source: { kind: 'owner-operating-capital', plan, evidenceRef: `founding:${date}:${clubId}` },
    });
  }
  runtime.cash = staged;
}
/** Current ownership and signed contract facts only. An expired agreement is not a new renewal. */
export function observeProfilePayroll(s:LeagueState,date:string):ProfilePayrollObservation[] {
  const year=profileCashDate(date).year,active=new Set(Object.values(s.rosters).flatMap(roster=>roster.active));
  const rows:ProfilePayrollObservation[]=[];
  for(const p of Object.values(s.players)) {
    if(!p.teamId || p.status!=='active') continue;
    const terms=p.contract?.major,metadata=p.profileMinorPayroll;
    if(!terms || !metadata) throw new Error('Owned player has no actual payroll facts');
    const term=requireProfileContractTerm(p.contract),annual=term.salaries.find(row=>row.season===year)?.amount;
    if(annual===undefined) continue; // Expired/free-agent or future agreement, with no current salary obligation.
    const firstSignedOn=metadata.firstSignedOn>terms.signedOn?metadata.firstSignedOn:terms.signedOn;
    const inMajors=active.has(p.id) || !!s.injuries[p.id]?.onList;
    const preparation=!!s.user && [s.user.teamId,s.twelve?.teamId].includes(p.teamId) && year<s.user.firstTeamYear;
    rows.push({playerId:p.id,contractRef:`${p.id}:${term.signedOn}:${term.firstSeason}:${term.lastSeason}`,teamId:p.teamId,
      level:terms.kind==='major' && inMajors?(preparation?'reserve':'major'):metadata.level,
      firstSignedOn,contractKind:terms.kind,majorAnnual:terms.kind==='major'?annual:0,minorAnnual:terms.minorAnnualMinimum,
      minorWeekly:terms.minorWeekly,majorSalaryGuaranteed:terms.majorSalaryGuaranteed,
      employment:s.injuries[p.id]?'injured':inMajors&&!preparation?'active':'training'});
  }
  return rows;
}

/** The legacy user fund is only a display projection once actual cash exists. */
export function syncProfileCashMirror(s:LeagueState):void {
  if(s.profileCash && s.user && s.profileCash.cash.clubs[s.user.teamId]) s.user.fund=profileCashToNative(s.profileCash.cash.clubs[s.user.teamId]!.balanceCents);
}
export function profileAvailableAcquisitionCash(s:LeagueState,clubId:string):number|undefined {
  return s.profileCash?profileCashToNative(runtimeAcquisitionCash(s.profileCash,clubId)):undefined;
}

/** Update the wage-floor projection only from paid, player-attributed P15 receipts. Later arrears
 * can increase a prior year's actual total; conservative F-est records are never overwritten. */
function syncPaidSalaryEvidence(s:LeagueState) {
  const runtime=s.profileCash!;
  for(const payroll of Object.values(runtime.payroll)) {
    const sums:Record<string,number>={};
    for(const batch of Object.values(payroll.batches)) if(runtime.cash.operations[batch.id]?.status==='paid') for(const row of batch.players) sums[row.playerId]=(sums[row.playerId] ?? 0)+row.amountCents;
    for(const [id,amount] of Object.entries(sums)) {
      const p=s.players[id];if(!p) continue;
      const old=p.service.majorContractService?.salaryPayments.find(row=>row.season===payroll.year),basePaid=profileCashToNative(amount);
      if(old && old.basis!=='actual') throw new Error('Actual salary overlaps a conservative estimate');
      if(old) old.basePaid=basePaid;else recordProfileBasePay(s,p,payroll.year,basePaid,'actual');
    }
  }
}
export function finishProfileCashDay(s:LeagueState,date:string):void {
  if(!s.profileCash) return;
  if(!profileOf(s.league ?? 'kbo').serviceArbitration) throw new Error('Actual MLB cash attached to another league');
  if(s.user) assertProfileCashMirror(s.profileCash.cash,s.user.teamId,s.user.fund);
  const calendar=createProfileMajorPayCalendar(profileCashDate(date).year);
  const changed=closeProfileCashDay(s.profileCash,date,observeProfilePayroll(s,date),profileCashOperatingPlans(s,date),()=>calendar,s.user?.teamId);
  if (changed && profileCashDate(date).payday) {
    syncPaidSalaryEvidence(s);
    syncProfileDraftFeePayments(s);
  }
  syncProfileCashMirror(s);
}

/** Gate evidence is the completed game's actual attendance, with no season-end second payment. */
export function recordProfileRegularGameCash(s:LeagueState,game:{id:string;home:string;date:string},attendance:number):void {
  if(!s.profileCash) return;
  if(s.user) assertProfileCashMirror(s.profileCash.cash,s.user.teamId,s.user.fund);
  const e=profileOf(s.league ?? 'kbo').economy!;
  if(!Number.isSafeInteger(attendance)||attendance<0) throw new Error('Invalid actual game attendance');
  for(const [category,amount] of [['gate',attendance*e.ticket.price],['concessions',attendance*e.concessions.operator],['game-operations',e.perHomeGame]] as const) {
    const amountCents=Math.round(amount*100_000),expense=category==='game-operations';
    applyProfileRuntimePayment(s.profileCash,{id:`game:${game.id}:${category}`,basis:'actual',kind:'payment',date:game.date,accountingYear:Number(game.date.slice(0,4)),category,evidenceRef:`completed-game:${game.id}`,
      ...(expense?{fromClubId:game.home,admission:'obligation' as const}:{toClubId:game.home}),amountCents});
  }
  syncProfileCashMirror(s);
}

/** A summary of actual receipts, never a year-end transfer or automatic owner top-up. */
export function profileActualClubReport(s:LeagueState,clubId:string,year:number):ClubReport|undefined {
  if(!s.profileCash) return undefined;
  const totals:Record<string,number>={};
  for(const receipt of Object.values(s.profileCash.cash.operations)) {
    const r=receipt.request;if(r.kind!=='payment'||r.accountingYear!==year||receipt.status!=='paid'||r.fromClubId!==clubId&&r.toClubId!==clubId) continue;
    totals[r.category]=(totals[r.category] ?? 0)+profileCashToNative(receipt.paidCents);
  }
  const amount=(key:string)=>totals[key] ?? 0;
  const revenue={gate:amount('gate'),broadcast:amount('broadcast'),sponsors:amount('sponsors'),naming:0,merchandise:amount('merchandise'),concessions:amount('concessions'),postseason:amount('postseason')};
  const expenses={players:amount('salary:major')+amount('fa-signing-bonus')+amount('fa-incentive'),staff:amount('staff'),frontOffice:amount('benefits')+amount('draft-overage-fee'),gameDays:amount('game-operations'),ballpark:amount('maintenance'),farm:amount('minor-budget-funding')+amount('draft-signing-bonus'),marketing:0};
  const games=s.scores.filter(g=>g.date.startsWith(`${year}-`)&&g.home===clubId),fans=games.reduce((n,g)=>n+(g.att ?? 0),0);
  return {year,fans,homeGames:games.length,price:1,revenue,expenses,support:amount('support'),
    operating:Object.values(revenue).reduce((n,a)=>n+a,0)-Object.values(expenses).reduce((n,a)=>n+a,0)};
}
