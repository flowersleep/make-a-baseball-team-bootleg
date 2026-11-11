import {policyEffect} from './club-policy-effects';
import {eventTicketShare} from './club-event-effects';
import {foundingCashPlan,independentClub} from './club-ownership';
import { clubCityEffect } from './club-city-effects';
import { investmentAnnual,investmentRevenueShare } from './club-investments';
import { equipmentMaintenance } from './club-equipment';
import { clubContentEnabled } from '../content/flags';
import { campusEffect, campusNewUpkeep } from './club-campus';
import { supportFactor } from './scenarios';
import type { MajorOwnershipIndex } from './profile-major-ownership';
import type { Player } from '../model/types';
import type { ClubReport,LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { openProfileCashAccount,profileNativeToCashCents,profileCashToNative,assertProfileCashMirror,type ProfileCashOpening } from './profile-cash-book';
import { createProfileCashRuntime,closeProfileCashDay,applyProfileRuntimePayment,runtimeAcquisitionCash } from './profile-cash-runtime';
import { profileFixedMajorPayCalendar } from './profile-major-payroll';
import type { ProfilePayrollBatch, ProfilePayrollObservation } from './profile-payroll-accrual';
import { requireProfileContractTerm } from './profile-contract-term';
import { profileFinanceBookProblem,profileFastFinanceBounds } from './profile-finance-validation';
import { profileCashDate,type ProfileCashOperatingPlan } from './profile-cash-calendar';
import { recordProfileBasePay } from './profile-service-contracts';
import { MLB_FOUNDING_BUDGETS } from '../rules/profiles/mlb-founding';
import { addCalendarDays } from './profile-calendar';
import { syncProfileDraftFeePayments } from './profile-mlb-draft-cash';
import { fixedPayrollContract, type FixedPayTerm } from './profile-payroll-contract-observation';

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
    const managed=foundingCashPlan(s,team.id);
    const expansion=managed?.expansion ?? (team.id===s.user?.teamId || team.id===s.twelve?.teamId);
    const plan=managed?.plan ?? (expansion?s.user?.settings.financePlan ?? 'standard':'standard');
    const first=managed?.first ?? (expansion?s.user!.firstTeamYear:team.firstTeamFrom ?? -Infinity);
    const opening=s.profileCash?.cash.clubs[team.id]?.opening.openedOn;
    const founding=expansion && opening?.startsWith(`${year}-`);
    const upkeep = team.id===s.user?.teamId && clubContentEnabled() ? campusNewUpkeep(s,team.id,year) : undefined;
    const content = upkeep ? { maintenance:upkeep.ballpark, training:upkeep.training, equipment:equipmentMaintenance(s,team.id), investment:investmentAnnual(s,year,team.id), sponsorShare:campusEffect(s,'sponsorRevenue',team.id,year)+investmentRevenueShare(s,'sponsor',team.id,year)+clubCityEffect(s,'sponsorRevenue',team.id,year), merchShare:campusEffect(s,'merchRevenue',team.id,year)+investmentRevenueShare(s,'merch',team.id,year)+clubCityEffect(s,'merchRevenue',team.id,year) } : undefined;
    plans[team.id]={plan,...(content ? {content} : {}),...(independentClub(s,team.id) ? {supportMultiplier:0} : team.id===s.user?.teamId&&s.user.settings.scenario ? {supportMultiplier:supportFactor(s.user.settings)} : {}),phase:founding?'founding':year<first?'preparation':'major',...(founding?{startedOn:opening}: {})};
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
import { copyProfileRule5SalaryShare, sameProfileRule5SalaryShare } from './profile-rule5-payroll';

const observedPayroll = new WeakMap<Player, { contract: Player['contract']; major: NonNullable<Player['contract']>['major']; year: number; fixed?: FixedPayTerm; term: ReturnType<typeof requireProfileContractTerm>;
  firstMinorSignedOn: string; minorLevel: NonNullable<Player['profileMinorPayroll']>['level']; inMajors: boolean; preparation: boolean;
  signedOn: string; firstSeason: number; lastSeason: number; bonus: number; salaryRows: number; annual: number; basis: string; row: Readonly<ProfilePayrollObservation> }>();
/** Current ownership and signed contract facts only. An expired agreement is not a new renewal. */
export function observeProfilePayroll(s:LeagueState,date:string,ownership?:MajorOwnershipIndex):ProfilePayrollObservation[] {
  const year=profileCashDate(date).year,active=new Set(Object.values(s.rosters).flatMap(roster=>roster.active));
  const preparing = !!s.user && year < s.user.firstTeamYear;
  const expansionUser = preparing ? s.user!.teamId : undefined, expansionCpu = preparing ? s.twelve?.teamId : undefined;
  const injuries = new Map(Object.entries(s.injuries));
  const sharingToday = new Map(Object.entries(s.profileMlbRule5Holds ?? {}).flatMap(([id, hold]) => {
    const share = hold.salaryShare;
    return share && share.from <= date && date <= share.through ? [[id, share] as const] : [];
  }));
  if (ownership && (ownership.state !== s || ownership.players !== s.players)) throw new Error('Payroll ownership belongs to another state');
  const rows:ProfilePayrollObservation[]=[];
  for (const id of ownership?.ordered ?? Object.keys(s.players)) {
    const p = s.players[id]!;
    if(!p.teamId || p.status!=='active') continue;
    const terms=p.contract?.major,metadata=p.profileMinorPayroll;
    if(!terms || !metadata) throw new Error('Owned player has no actual payroll facts');
    const saved = observedPayroll.get(p), last = saved?.row;
    const injury = injuries.get(p.id);
    const inMajors=active.has(p.id) || !!injury?.onList;
    const preparation=preparing && (p.teamId===expansionUser || p.teamId===expansionCpu);
    const employment = injury?'injured':inMajors&&!preparation?'active':'training';
    const rule5Share = sharingToday.get(id);
    // Signed facts are deeply frozen by the real-play boundary. An unchanged
    // agreement needs only today's ownership, assignment, injury and sharing facts.
    if (saved?.fixed && last && saved.contract === p.contract && saved.major === terms && saved.year === year &&
        last.playerId === p.id && last.teamId === p.teamId && saved.firstMinorSignedOn === metadata.firstSignedOn &&
        saved.minorLevel === metadata.level && saved.inMajors === inMajors && saved.preparation === preparation &&
        last.employment === employment && sameProfileRule5SalaryShare(last.rule5Share, rule5Share)) {
      rows.push(last);
      continue;
    }
    const fixed = saved?.fixed && saved.major === terms && saved.year === year ? saved.fixed : fixedPayrollContract(s, p.contract, year);
    const term=fixed?.term ?? terms.term ?? requireProfileContractTerm(p.contract),annual=fixed ? fixed.annual : term.salaries[year-term.firstSeason]?.amount;
    if(annual===undefined) { requireProfileContractTerm(p.contract); continue; } // Known expired or future agreement.
    const firstSignedOn=metadata.firstSignedOn>terms.signedOn?metadata.firstSignedOn:terms.signedOn;
    const level = terms.kind==='major' && inMajors?(preparation?'reserve':'major'):metadata.level;
    const majorAnnual = terms.kind==='major'?annual:0;
    // All facts are observed live, including same-object edits and injuries. A frozen scalar
    // observation can also be the accrual interval's evidence without copying it every day.
    if (saved && last && saved.contract === p.contract && saved.term === term && (fixed && saved.major === terms && saved.year === year || term.schema === 1 &&
        saved.bonus === term.signingBonus && saved.salaryRows === term.salaries.length && saved.annual === annual && saved.basis === terms.basis && terms.signedOn === term.signedOn &&
        saved.signedOn === term.signedOn && saved.firstSeason === term.firstSeason && saved.lastSeason === term.lastSeason &&
        last.contractKind === terms.kind && last.majorAnnual === majorAnnual && last.minorAnnual === terms.minorAnnualMinimum &&
        last.minorWeekly === terms.minorWeekly && last.majorSalaryGuaranteed === terms.majorSalaryGuaranteed) &&
        last.playerId === p.id && last.teamId === p.teamId && last.level === level && last.firstSignedOn === firstSignedOn &&
        last.employment === employment && sameProfileRule5SalaryShare(last.rule5Share, rule5Share)) rows.push(last);
    else {
      // Full contract validation belongs to a changed observation/signing and save/load.
      // Reusing an identical frozen payroll fact does not rescan its legacy salary history.
      requireProfileContractTerm(p.contract);
      const row = Object.freeze({playerId:p.id,contractRef:`${p.id}:${term.signedOn}:${term.firstSeason}:${term.lastSeason}`,teamId:p.teamId,
        level,firstSignedOn,contractKind:terms.kind,majorAnnual,minorAnnual:terms.minorAnnualMinimum,
        minorWeekly:terms.minorWeekly,majorSalaryGuaranteed:terms.majorSalaryGuaranteed,employment,
        ...(rule5Share ? { rule5Share: copyProfileRule5SalaryShare(rule5Share) } : {})});
      observedPayroll.set(p, { contract: p.contract, major: terms, year, fixed, term, signedOn: term.signedOn, firstSeason: term.firstSeason,
        firstMinorSignedOn: metadata.firstSignedOn, minorLevel: metadata.level, inMajors, preparation,
        lastSeason: term.lastSeason, bonus: term.signingBonus, salaryRows: term.salaries.length, annual, basis: terms.basis, row });
      rows.push(row);
    }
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
function syncPaidSalaryEvidence(s: LeagueState, batches: readonly ProfilePayrollBatch[]) {
  for (const batch of batches) for (const row of batch.players) {
    const p = s.players[row.playerId];
    if (!p) continue;
    const old = p.service.majorContractService?.salaryPayments.find(row => row.season === batch.year);
    if (old && old.basis !== 'actual') throw new Error('Actual salary overlaps a conservative estimate');
    const basePaid = profileCashToNative(row.amountCents + (old ? profileNativeToCashCents(old.basePaid) : 0));
    if (old) old.basePaid = basePaid;
    else recordProfileBasePay(s, p, batch.year, basePaid, 'actual');
  }
}
export function finishProfileCashDay(s:LeagueState,date:string,ownership?:MajorOwnershipIndex):void {
  if(!s.profileCash) return;
  if(!profileOf(s.league ?? 'kbo').serviceArbitration) throw new Error('Actual MLB cash attached to another league');
  if(s.user) assertProfileCashMirror(s.profileCash.cash,s.user.teamId,s.user.fund);
  const calendar=profileFixedMajorPayCalendar(profileCashDate(date).year);
  const newlyPaid: ProfilePayrollBatch[] = [];
  const changed=closeProfileCashDay(s.profileCash,date,observeProfilePayroll(s,date,ownership),profileCashOperatingPlans(s,date),()=>calendar,s.user?.teamId,newlyPaid);
  if (changed && profileCashDate(date).payday) {
    syncPaidSalaryEvidence(s, newlyPaid);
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
  for(const [category,amount] of [['gate',attendance*e.ticket.price*(1+investmentRevenueShare(s,'gate',game.home))*(1+policyEffect(s,'ticketPrice',game.home)+eventTicketShare(s,game.home))],['concessions',(attendance+clubCityEffect(s,'footfall',game.home))*e.concessions.operator*(1+campusEffect(s,'concessionRevenue',game.home)+clubCityEffect(s,'concessionRevenue',game.home))],['game-operations',e.perHomeGame]] as const) {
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
  const revenue={...(amount('investment-income')||amount('insurance')?{investment:amount('investment-income'),insurance:amount('insurance')}:{}),gate:amount('gate'),broadcast:amount('broadcast'),sponsors:amount('sponsors'),naming:0,merchandise:amount('merchandise'),concessions:amount('concessions'),postseason:amount('postseason')};
  const expenses={...(amount('investment-upkeep')?{investment:amount('investment-upkeep')}:{}),players:amount('salary:major')+amount('release-salary')+amount('fa-signing-bonus')+amount('fa-incentive'),staff:amount('staff')+amount('staff-contract'),frontOffice:amount('benefits')+amount('draft-overage-fee')+amount('competitive-balance-tax')+amount('club-operations')+amount('club-discipline'),gameDays:amount('game-operations'),ballpark:amount('maintenance')+amount('campus-maintenance'),farm:amount('equipment-maintenance')+amount('campus-training')+amount('minor-budget-funding')+amount('draft-signing-bonus')+amount('international-signing-bonus')+amount('training'),marketing:amount('marketing')};
  const games=s.scores.filter(g=>g.date.startsWith(`${year}-`)&&g.home===clubId),fans=games.reduce((n,g)=>n+(g.att ?? 0),0);
  return {year,fans,homeGames:games.length,price:1,revenue,expenses,support:amount('support'),
    operating:Object.values(revenue).reduce((n,a)=>n+a,0)-Object.values(expenses).reduce((n,a)=>n+a,0)};
}
