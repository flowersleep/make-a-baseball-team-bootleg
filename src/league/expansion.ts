import {careerDevelopmentCap} from './league-scenario-effects';
import {prepareCareerExpansion,finishCareerFounding} from './league-scenario-expansion';
import {finishMergerDraft} from './league-scenario-merger';
import {policyEffect} from './club-policy-effects';
import {clubContentEnabled} from '../content/flags';
import {budgetFor} from './expansion-budget';
export {budgetFor} from './expansion-budget';
import { hasProfileBoard, profileBoardDecision, resolveProfileBoard } from './profile-board-meeting';
import { recordOwnerFundedEntry } from './profile-entry-funding';
import { openProfileFoundingCash } from './profile-cash-state';
import { createProfileMinorSigning } from './profile-service-contracts';
import { beginProfileSeasonDay } from './season';
import { foreignOwnershipRoom } from './profile-registration';
import { profileDistributionDecision, submitProfileDistribution } from './profile-distribution';
import { foundingAssignments, foundingSavedMessage } from './profile-founding';
import { profileDraftSlots, draftMessage } from './profile-draft';
import { nameDraftClass } from './names';
import { asiaQuotaValue } from '../rules/access';
import { farmLevel } from './farm';
import { autoNaturalize, naturalizeDecision, resolveNaturalize } from './naturalize';
import { k as __i18n_k } from '../i18n/index';
import { noteMove } from './moves';
import { FOREIGN_TROUBLE } from './scandals';
/* The user's expansion club: founding in summer 2026, the first drafts, the special draft from the
   other clubs, free agents, foreign players and the step up to the first team.

   Rules follow the NC (2011–13) and KT (2013–15) precedents where known (docs/RULES.md §8) and the
   game assumptions in RULES.md §9. Money is in 만 원 (10,000 = 1억). */
import { employedAlumni, fameOf } from './alumni';
import { startYear } from './era';
import { generateDraftPool, hashUnit, rng } from '../draftroom';
import { cityById } from '../club/cities';
import { scenarioDef, supportFactor } from './scenarios';
import { WARD } from './ward';
import { addAlert } from './alerts';
import { profileFantasyPickAllowed } from './profile-fantasy';
import { aiFantasyChoice, isFantasyWinter, makeFantasyPick } from './fantasy';
import { baseSupport, electMayor } from './parent';
import { capPlayers, foreignCap, foreignCost, slotForeigners } from './foreigncap';
import { milestone, unlock } from './milestones';
import type { ParentCompanyType } from '../club/types';
import { fromDraftProspect, placeClass } from '../model/player';
import type { Player, PlayerId, Team, TeamId } from '../model/types';
import { boardRulesAvailable, foreignNewCapUsd, minimumSalaryFor, expansionTerms, leagueProfile, rules } from '../rules/profile';
import { foreignContract, storedFromUsd, renewSalary, salaryIn, usdTotal } from './contracts';
import { splitContract, usd } from './foreign';
import { dealTotal, reply, signsElsewhere, suggestedOffer, termsFor, type ForeignOffer } from './foreigntalks';
import { projectedPayroll as marketPayroll } from './market';
import { clubOptionsDue } from './fa';
import { foreignSlots } from './manager';
import {
  advanceOffseason,
  DRAFT_PATHS,
  DRAFT_ROLES,
  preferredDraftChoice,
  aiForeignRenewals,
  developmentContract,
  foreignOn,
  makePick,
  submitDraftPick,
  removeFromRoster,
  foreignLeaves,
  foreignRenewalAsk,
  lastRecord,
  rosterLimit,
  setOffseasonHooks,
  sign,
  standardSlots,
  type OffseasonStep,
} from './offseason';
import { ageIn, currentValue, DRAFT_ROOM_YEAR, isForeign, isPitcher, keepValue, makeForeign, shiftProspect, veteranOnMarket, withEra } from './players';
import { DIFFICULTY, FOREIGN_TALKS, OFFSEASON, PARENT } from './tuning';
import { balancedForeign, FOREIGN_KINDS, FOREIGN_LIST, foreignPoolAsk, foreignPoolPlayers, leavePool, poolEntry } from './foreignpool';
import { marchEvents, nextNationalDecision, novemberEvents } from './national';
import { devDecision } from './development';
import { developmentClosed } from './features';
import { disputeDecision } from './dispute';
import { relocationDecision } from './relocation';
import { mergerDecision } from './merger';
import { homecomings } from './returnees';
import { conditionUnified, foundNorthClubs, NORTH_AI_CLUBS } from './unified';
import { moveBlocked, moveToClub } from './clubmove';
import { foundRival, suggestRival, RIVAL_ID, autoProtect, checkRival, checkRivalProtect, resolveRival, resolveRivalProtect, rivalDecision, rivalProtectDecision, rivalStep } from './rival';
import {
  autoAnnual,
  campDecision,
  checkAnnual,
  developmentDecision,
  isAnnual,
  militaryDecision,
  retireDecision,
  resolveAnnual,
  rookieBonusDecision,
  salariesDecision,
  postingDecision,
  sponsorDecision,
  staffDecision,
  yearlyGrant,
  type AnnualInput,
} from './userclub';
import { developmentIds, emptyRoster, firstTeamIds, orgIds, registeredIds, type Decision, type DraftSlot, type ExpansionSettings, type LeagueState, type RivalSettings, type UserClub, aiFoundingClubs, rightsHeld } from './state';
import { openTryout, runTryout, takeTryoutPick, tryoutYear } from './tryout';
import { historicForeignCap } from '../rules/history';
import { autoBoard, boardDecision, LEGACY_BOARD_FROM, resolveBoard, type BoardVote } from './board';
import { autoDevForeign, devForeignDecision, resolveDevForeign } from './devforeign';
import { japanPersuasion, persuadeAbroadChance, staysHome } from './abroad';
import { abroadDeal } from './fa';
import { cutForeigner, foreignOver, freeAgentsFor } from './offseason';

export const EXPANSION_ID = 'new';
export const FOUNDING_DATE = '2026-07-01';
/** July 1 of the starting year (2026, or earlier for 「백 투 더 패스트」). */
export const foundingDate = () => `${startYear()}-07-01`;

// ── Money and difficulty ─────────────────────────────────────────────────────────────────────────

const DIFFICULTY_MONEY = DIFFICULTY.money;

export const STADIUM_PLANS = {
  existing: { label: __i18n_k("league.expansion.existing.label.eb9ed559"), seats: null as number | null, opens: null as number | null },
  // Opening three to five seasons after the founding (2029–2031 in the usual calendar).
  newMedium: { label: __i18n_k("league.expansion.newMedium.label.ce1f6012"), seats: 15_000, get opens() { return startYear() + 3; } },
  newLarge: { label: __i18n_k("league.expansion.newLarge.label.b74bcba1"), seats: 22_000, get opens() { return startYear() + 4; } },
  dome: { label: __i18n_k("league.expansion.dome.label.db5119df"), seats: 20_000, get opens() { return startYear() + 5; } },
  // 1.8.1 (the 1.8 feedback): a big-city ballpark like 잠실's, three or four seasons later still. Its upkeep grows with
  // the seats (finance.ts), so it pays only where the crowds come.
  newGrand: { label: __i18n_k("league.expansion.text.536e4d98"), seats: 30_000, get opens() { return startYear() + 5; } },
  newMega: { label: __i18n_k("league.expansion.text.45a3374c"), seats: 40_000, get opens() { return startYear() + 6; } },
} as const;

/** Felt difficulty, 1 (easy) to 5 (hard) stars, from money, market and ballpark. */
export function difficultyStars(settings: ExpansionSettings): number {
  const b = budgetFor(settings);
  const city = cityById(settings.cityId)!;
  const money = 1 - Math.min(1, b.payrollBudget / (leagueProfile().founding?.difficultyPayrollScale ?? 1_200_000));
  const market = 1 - city.market / 100;
  const seats = settings.stadium === 'existing' ? city.stadium.seats : STADIUM_PLANS[settings.stadium].seats!;
  const park = seats < 10_000 ? 1 : seats < 15_000 ? 0.5 : 0;
  const base = { easy: -0.08, normal: 0, hard: 0.08 }[settings.difficulty];
  // The owner beyond its money (V0.16): in the balance runs a citizen club was the hardest by far, more than its
  // budget alone shows (docs/BALANCE.md).
  const owner = { conglomerate: 0, midsize: 0.03, namingRights: 0.03, citizen: 0.12 }[settings.parentType];
  return Math.max(1, Math.min(5, Math.round(1 + (money * 0.5 + market * 0.3 + park * 0.2 + base + owner) * 5)));
}

/**
 * What this combination will be hard about (1.6.0, from the 1.4 review): concrete risks beyond the stars, from the
 * market, the ballpark, the owner, the start and the rules chosen.
 */
export function foundingRisks(settings: ExpansionSettings): string[] {
  const b = budgetFor(settings);
  const city = cityById(settings.cityId)!;
  const out: string[] = [];
  const eok = (n: number) => __i18n_k("league.expansion.foundingRisks.eok.db0fc332", { value: Math.round(n / 10000) });
  const foreign = storedFromUsd(OFFSEASON.foreign.newReserveUSD * (leagueProfile().registration?.foreign.cpuRecruitingTarget ?? 3) + asiaQuotaValue('asiaQuotaCapUSD'));
  out.push(__i18n_k("league.expansion.foundingRisks.fa4f3aab", { eok: eok(foreign), eok2: eok(b.payrollBudget), value: Math.round((foreign / b.payrollBudget) * 100) }));
  if (city.market < 50) out.push(__i18n_k("league.expansion.foundingRisks.b43324b9", { market: city.market }));
  else if (city.market >= 75) out.push(__i18n_k("league.expansion.foundingRisks.a334a86c", { market: city.market, competition: city.competition }));
  const seats = settings.stadium === 'existing' ? city.stadium.seats : null;
  if (seats != null && seats < 10_000) out.push(__i18n_k("league.expansion.foundingRisks.46e7df40", { name: city.stadium.name, value: seats.toLocaleString('ko-KR') }));
  if (settings.stadium !== 'existing') out.push(__i18n_k("league.expansion.foundingRisks.55abc3c9", { opens: STADIUM_PLANS[settings.stadium].opens, name: city.stadium.name }));
  if (settings.parentType === 'conglomerate') out.push(__i18n_k("league.expansion.foundingRisks.a15cfdb2"));
  if (settings.parentType === 'midsize') out.push(__i18n_k("league.expansion.foundingRisks.49d0c912"));
  if (settings.parentType === 'namingRights') out.push(__i18n_k("league.expansion.foundingRisks.7e7cc5ec"));
  if (settings.parentType === 'citizen') out.push(__i18n_k("league.expansion.foundingRisks.e09fbc64"));
  out.push(settings.promotion === 'immediate' ? __i18n_k("league.expansion.foundingRisks.0746f336") : __i18n_k("league.expansion.foundingRisks.7e610145"));
  if (settings.firing) out.push(__i18n_k("league.expansion.foundingRisks.8a38701e", { fireBelow: PARENT.fireBelow, value: settings.scenario === 'comeback' ? __i18n_k("league.expansion.foundingRisks.ea3abb94") : '' }));
  if (settings.difficulty === 'hard') out.push(__i18n_k("league.expansion.foundingRisks.1e12cf59"));
  return out;
}

const user = (s: LeagueState): UserClub => {
  if (!s.user) throw new Error('no user club');
  return s.user;
};
/** Pays from the fund. Founding fees are capital: the owner's yearly support does not cover them. */
const spend = (s: LeagueState, label: string, amount: number, capital = false) => {
  const u = user(s);
  u.fund -= amount;
  u.ledger.push({ year: s.year, label, amount: -amount, ...(capital ? { capital } : {}) });
};

// ── Founding ─────────────────────────────────────────────────────────────────────────────────────

export function foundClub(s: LeagueState, settings: ExpansionSettings) {
  if (s.user) throw new Error('a club is already founded');
  if (settings.scenario && !leagueProfile().scenarios.includes(settings.scenario)) throw new Error('Scenario is not supported by this league');
  if (leagueProfile().founding?.entryFeeFunding === 'pending') throw new Error('MLB entry-fee funding decision is pending');
  const assignments = foundingAssignments(settings, EXPANSION_ID, RIVAL_ID, { seed: s.seed, firstTeamYear: startYear() + (settings.promotion === 'immediate' ? 1 : 2) });
  const city = cityById(settings.cityId);
  if (!city) throw new Error(`unknown city ${settings.cityId}`);
  const y0 = startYear();
  if (s.profileCash && !beginProfileSeasonDay(s, foundingDate())) throw new Error('The league paused before the founding day');
  prepareCareerExpansion(s,settings);
  const firstTeamYear = settings.promotion === 'immediate' ? y0 + 1 : y0 + 2;
  const plan = STADIUM_PLANS[settings.stadium];
  const team: Team = {
    id: EXPANSION_ID,
    name: settings.name.trim(),
    short: settings.short.trim(),
    color: settings.color,
    region: city.name,
    kind: 'expansion',
    founded: y0,
    firstTeamFrom: firstTeamYear,
    benefitsUntil: firstTeamYear + expansionTerms().benefitSeasons - 1,
    parent: { type: settings.parentType, name: settings.parentName.trim() },
    stadium: { name: city.stadium.name, size: city.stadium.seats < 10_000 ? 'small' : city.stadium.seats >= 20_000 ? 'large' : 'medium', capacity: city.stadium.seats, ownership: 'municipalLease' },
  };
  if (assignments) {
    s.profileAssignments = assignments;
    s.leagueSides = { sides: Object.fromEntries(Object.entries(assignments.leagues).map(([id, league]) => [id, league === leagueProfile().founding!.leagues[0] ? 'dream' : 'magic'])), playoffs: leagueProfile().postseason.style === 'mlb12' ? 'kbo' : 'npb' };
  }
  s.teams.push(team);
  s.rosters[EXPANSION_ID] = emptyRoster();
  const b = budgetFor(settings);
  s.user = { teamId: EXPANSION_ID, settings, fund: b.fund, payrollBudget: b.payrollBudget, firstTeamYear, ledger: [], support: Math.round(baseSupport(settings.parentType, settings.financePlan) * DIFFICULTY_MONEY[settings.difficulty] * supportFactor(settings)), trust: scenarioDef(settings.scenario)?.owner?.startTrust ?? PARENT.startTrust, budgetScale: 1 };
  if (settings.scenario) s.user.scenario = { status: 'active' };
  // 1.9.9: the board changes the rules by vote; in a legacy game only once the KBO's own history is played out.
  if (settings.board && (boardRulesAvailable(s) || hasProfileBoard(s))) s.board = { on: true, since: s.legacy ? LEGACY_BOARD_FROM : y0, changes: [], log: [] };
  // 1.8.1, scenario 돌아온 탕아: SSG has moved to its dome in 청라, leaving 문학 to us (game fiction).
  if (settings.scenario === 'prodigal') {
    const ssg = s.teams.find((t) => t.id === 'ssg');
    if (ssg) ssg.stadium = { ...ssg.stadium, name: __i18n_k("league.expansion.text.86c13ef1"), size: 'dome', capacity: 21_000 };
  }
  // 1.8.0, scenario 부상병동: the new fitness trainer arrives with his programme (ward.ts).
  if (settings.scenario === 'ward')
    addAlert(s, {
      id: 'ward-trainer',
      date: foundingDate(),
      kind: 'owner',
      title: __i18n_k("league.expansion.text.d57db4c0"),
      lines: [__i18n_k("league.expansion.text.8d318296"), __i18n_k("league.expansion.text.f57bd081", { x: WARD.injury, rehab: Math.round((WARD.rehab - 1) * 100), fatigue: WARD.fatigue, pitches: WARD.pitchLimit })],
      tone: 'bad',
    });
  // 1.9.2, 통일 한국: the north's five other clubs are founded with ours (unified.ts).
  // 2.0.43: with the twelfth club to come (the twelve-club setting), four of them, so the league still ends at sixteen.
  if (settings.scenario === 'unified' || settings.scenario === 'unifiedFree') foundNorthClubs(s, y0, firstTeamYear, settings.cityId, settings.twelve && settings.twelve.mode !== 'off' ? NORTH_AI_CLUBS - 1 : NORTH_AI_CLUBS);
  // A citizen club is founded by the mayor elected in June 2026 (parent.ts).
  if (settings.parentType === 'citizen') s.user.mayor = electMayor(s, y0);
  if (leagueProfile().founding?.entryFeeFunding === 'owner-contribution') recordOwnerFundedEntry(s, EXPANSION_ID, foundingDate());
  else spend(s, __i18n_k("league.expansion.foundClub.b77f9a73"), b.entryFee, true);
  spend(s, __i18n_k("league.expansion.foundClub.db42ddad"), b.developmentFund, true);
  const founding = leagueProfile().founding;
  if (founding) {
    spend(s, foundingSavedMessage('deposit'), b.deposit, true);
    s.user.foundingDeposit = { amount: b.deposit, paidIn: y0, returnIn: y0 + founding.depositReturnAfter };
    if (founding.simultaneousCompanion) foundRival(s, { ...suggestRival(s, y0), format: 'two' }, y0, firstTeamYear);
    if (founding.entryFeeFunding === 'owner-contribution' && s.twelve) recordOwnerFundedEntry(s, s.twelve.teamId, foundingDate());
  } else s.user.ledger.push({ year: s.year, label: __i18n_k("league.expansion.foundClub.label.6c985efe", { value: b.deposit / 10000 }), amount: 0 });
  if (s.profileCash) {
    openProfileFoundingCash(s, foundingDate());
    const reserve = (s.majorRoster ??= { reserve: {} }).reserve;
    reserve[EXPANSION_ID] ??= [];
    if (s.twelve) reserve[s.twelve.teamId] ??= [];
  }
  if (plan.opens) s.user.ledger.push({ year: s.year, label: __i18n_k("league.expansion.foundClub.label.4fa11646", { label: plan.label, opens: plan.opens }), amount: 0 });
  // 1.6.0, scenario 강철야구: the first squad is retired players and players nobody drafted, and a bigger tryout.
  s.pending = settings.scenario === 'steel' ? { kind: 'tryout', candidates: [...comebackPool(s), ...tryoutPool(s).filter((p) => p.status === 'amateur')].map((p) => p.id), max: STEEL.tryout } : { kind: 'tryout', candidates: tryoutPool(s).map((p) => p.id), max: 20 };
  milestone(s, y0, __i18n_k("league.expansion.foundClub.01955d41", { foundingDate: foundingDate(), name: team.name, name2: city.name }), 'founded');
  unlock(s, 'founded', y0);
  finishCareerFounding(s);
}

/** 강철야구: how many it signs at the tryout, and the retired players it looks at (the best now, the famous first on a tie). */
const STEEL = { tryout: 36, retired: 30, maxAge: 41, retiredSince: 8 } as const;

/** Retired players who could come back: a first-team career, retired lately, not on any club's staff. 2.0.73: not one
    whose career an injury ended (he would only retire again). */
function comebackPool(s: LeagueState): Player[] {
  const y0 = startYear();
  const staff = employedAlumni(s);
  return Object.values(s.players)
    .filter((p) => p.status === 'retired' && !p.life?.careerOver && !rightsHeld(s, p.id) && !isForeign(p) && p.career.some((c) => !c.level) && (p.career.at(-1)?.year ?? 0) >= y0 - STEEL.retiredSince && ageIn(p, y0 + 1) <= STEEL.maxAge && !staff.has(p.id))
    .sort((a, b) => currentValue(b) + fameOf(s, b) * 0.1 - (currentValue(a) + fameOf(s, a) * 0.1))
    .slice(0, STEEL.retired);
}

/** Independent-league players, overseas returnees and recently released pros for the founding tryout (2.0.73: not one
    whose career an injury ended). */
function tryoutPool(s: LeagueState): Player[] {
  const y0 = startYear();
  // The usual calendar keeps its seed (the same tryout as before 1.6.0).
  const seed = `${s.seed}|tryout|${y0}`;
  // 1.9.6: as they were in their time when the league plays history (withEra).
  const pool = withEra(
    placeClass(
      generateDraftPool(seed)
        .players.filter((p) => ['독립구단', '해외독립 복귀', '마이너 복귀', '대졸'].includes(p.pathway) && p.age >= 21)
        // 1.7.0: born as many years later as the tryout is after Draft Room's (a 2016 game had them ten years too young).
        .map((p) => fromDraftProspect(shiftProspect(p, y0 - DRAFT_ROOM_YEAR), y0, seed))
        .map((p) => ({ ...p, id: `t${y0}-${p.origin.sourceId}` })),
      seed,
    ),
    seed,
  )
    .sort((a, b) => keepValue(b, y0 + 1) - keepValue(a, y0 + 1))
    .slice(0, 25);
  if (leagueProfile().founding) pool.splice(0, pool.length, ...nameDraftClass(pool, seed));
  for (const p of pool) s.players[p.id] = p;
  const released = Object.values(s.players)
    .filter((p) => p.status === 'retired' && !p.life?.careerOver && !rightsHeld(s, p.id) && p.career.length && (p.career.at(-1)?.year ?? 0) >= y0 - 1 && ageIn(p, y0 + 1) <= 33)
    .sort((a, b) => keepValue(b, y0 + 1) - keepValue(a, y0 + 1))
    .slice(0, 15);
  return [...released, ...pool];
}

// ── Offseason hooks ──────────────────────────────────────────────────────────────────────────────

const inFoundingPeriod = (s: LeagueState, next: number) => !!s.user && next <= s.user.firstTeamYear;

/** Draft order before a new club reaches the first team (the user's, and since V0.9 the twelfth club): priority
    picks, first in every round, extra picks after round two. */
function draftSlots(s: LeagueState, draftYear: number, order: TeamId[]): DraftSlot[] {
  const founding: { teamId: TeamId; first: boolean }[] = [];
  const u = s.user;
  // 2.0.43: our club's own first draft is its founding year's (the twelfth club's, when we moved to it).
  const ourFounded = s.teams.find((t) => t.id === u?.teamId)?.founded ?? startYear();
  if (u && !order.includes(u.teamId) && draftYear + 1 <= u.firstTeamYear) founding.push({ teamId: u.teamId, first: draftYear === (u.former?.length ? ourFounded : startYear()) });
  const tw = s.twelve;
  if (tw && tw.teamId !== u?.teamId && !order.includes(tw.teamId) && draftYear + 1 <= tw.firstTeam) founding.push({ teamId: tw.teamId, first: draftYear === tw.founded });
  // 1.9.2: the north's clubs, after ours.
  for (const c of aiFoundingClubs(s)) if (!order.includes(c.teamId) && draftYear + 1 <= c.firstTeam) founding.push({ teamId: c.teamId, first: draftYear === c.founded });
  if (leagueProfile().draftPolicy) {
    const clubs = [...founding.map((club) => club.teamId), ...order];
    return profileDraftSlots(s, draftYear, clubs, founding.filter((club) => club.first).map((club) => club.teamId));
  }
  if (!founding.length) return standardSlots(order, draftYear);
  const slots: DraftSlot[] = [];
  for (const f of founding) if (f.first) for (let i = 0; i < expansionTerms().rookiePriorityPicks; i++) slots.push({ teamId: f.teamId, label: __i18n_k("league.expansion.draftSlots.label.b31947fa") });
  const rounds = standardSlots(order, draftYear).length / order.length;
  for (let round = 1; round <= rounds; round++) {
    for (const f of founding) slots.push({ teamId: f.teamId, label: `${round}R` });
    for (const teamId of order) slots.push({ teamId, label: `${round}R` });
    if (round === 2) for (const f of founding) if (f.first) for (let i = 0; i < expansionTerms().extraPicksAfterRound2; i++) slots.push({ teamId: f.teamId, label: __i18n_k("league.expansion.draftSlots.label.c6ab1579") });
  }
  return slots;
}

/** Each existing club protects its best 20 eligible players (foreign players, soldiers and new signings are exempt). */
export function protectedLists(s: LeagueState, next: number) {
  const lists: Record<TeamId, PlayerId[]> = {};
  for (const teamId of firstTeamIds(s, next - 1)) {
    if (teamId === s.user?.teamId) continue;
    const eligible = registeredIds(s, teamId)
      .map((id) => s.players[id]!)
      .filter((p) => !isForeign(p) && p.proSince < next && !(p.contract?.kind === 'freeAgent' && p.contract.signedIn === next - 1));
    const ranked = eligible.sort((a, b) => keepValue(b, next) - keepValue(a, next));
    lists[teamId] = ranked.slice(expansionTerms().specialDraft.protected).map((p) => p.id);
  }
  return lists;
}

function foreignCandidates(s: LeagueState, next: number): Player[] {
  const buyer=clubContentEnabled()&&s.user?.managementSince!==undefined?s.user.teamId:EXPANSION_ID;
  const out: Player[] = [];
  // 2.0.81: balanced by kind (foreignpool.ts): at most so many released players of a kind, new faces filling the rest.
  const { shown, fresh } = balancedForeign(foreignPoolPlayers(s, buyer), FOREIGN_LIST.winter);
  const r = rng(`${s.seed}|foreign-offer|${next}`);
  for (const [key, kind, asia] of FOREIGN_KINDS)
    for (let i = 0; i < fresh[key]; i++) {
      if (leagueProfile().registration && asia && !asiaQuotaValue('asiaQuotaCapUSD')) continue;
      const p = makeForeign(s.seed, `fc${next}-${key}${i}`, next, { kind, asiaQuota: asia });
      p.status = 'amateur';
      // Asking price from the scout's grade and his background; new signings are capped at 100만 달러 (20만 for the Asia quota).
      p.contract = foreignContract(buyer, next, splitContract(p.origin.background!.ask, r), asia);
      s.players[p.id] = p;
      out.push(p);
    }
  // 1.7.0: now and then an old big-league name (카라스코, 클레빈저, 노바).
  const vet = veteranOnMarket(`${s.seed}|fc${next}`);
  if (vet) {
    const p = makeForeign(s.seed, `fc${next}-v`, next, { kind: vet.kind, asiaQuota: false, veteran: true });
    p.status = 'amateur';
    p.contract = foreignContract(buyer, next, splitContract(p.origin.background!.ask, rng(`${s.seed}|foreign-offer-v|${next}`)), false);
    s.players[p.id] = p;
    out.unshift(p);
  }
  // Foreign players with KBO experience other clubs let go (V0.7.3): the same cap, priced by their KBO record.
  for (const p of shown) {
    p.contract = foreignContract(buyer, next, splitContract(foreignPoolAsk(s, p), rng(`${s.seed}|foreign-pool-offer|${next}|${p.id}`)), !!p.origin.asiaQuota);
    out.push(p);
  }
  return policyEffect(s,'foreignCandidates')<0?out.slice(0,Math.max(0,out.length+policyEffect(s,'foreignCandidates'))):out;
}

export function decide(s: LeagueState, step: OffseasonStep): Decision | null {
  const u = s.user;
  const o = s.offseason;
  if (!u || !o) return null;
  const next = o.year + 1;
  const entering = next === u.firstTeamYear;
  const space = rosterLimit(next) - registeredIds(s, u.teamId).length;
  switch (step) {
    case 'board':
      // 1.9.9: the winter's board meeting, when it meets and our club is in the first team.
      return hasProfileBoard(s) ? profileBoardDecision(s, o.year) : boardDecision(s, o.year);
    case 'military':
      return militaryDecision(s);
    case 'international':
      // A November national team with our players first (V0.12), then the sponsor; 2.0.32: then the fall league,
      // Australia and the wrap-up camp (development.ts).
      return nextNationalDecision(s, novemberEvents(o.year)) ?? sponsorDecision(s, o.year) ?? devDecision(s);
    case 'develop':
      // The twelfth club (V0.9): founded this winter, or offered by the board; a naming-rights club's rare
      // shareholder dispute (V0.12).
      // 2.0.23: the north's clubs for a unified condition added this year (unified.ts).
      conditionUnified(s, o.year);
      // 2.0.37: the parent's move to a bigger city, a merger before the board.
      return rivalDecision(s, o.year) ?? disputeDecision(s, o.year) ?? relocationDecision(s, o.year) ?? mergerDecision(s, o.year);
    case 'retire':
      // Staff first; our players who want to retire follow (V0.11, userclub.ts).
      return staffDecision(s, o.year) ?? retireDecision(s);
    case 'posting': {
      // Posted players coming home first (their clubs hold the rights), then this winter's postings.
      const back = homecomings(s, next);
      return back.length ? { kind: 'returnee', rows: back } : postingDecision(s, next);
    }
    case 'retentionPlan': {
      const candidates = retentionCandidates(s, u.teamId, o.year);
      return candidates.length ? { kind: 'roster', candidates, release: recommendedRetentionCuts(s, u.teamId, o.year).length, limit: rosterLimit(next), retentionYear: o.year } : null;
    }
    case 'rookieContracts':
      return o.draft ? rookieBonusDecision(s, o.draft) : null;
    case 'renew':
      return salariesDecision(s);
    case 'camp':
      // The March tournament's squad (V0.12), then the camp plans.
      return nextNationalDecision(s, marchEvents(next)) ?? campDecision(s);
    case 'freeAgency': {
      if ((!s.league || s.league === 'kbo') && isFantasyWinter(s, o.year)) return null;
      // 2.0.37: our free agents Japan wants first (abroad.ts), then the club options.
      return abroadDecision(s, next) ?? faOptionsDecision(s, next);
    }
    case 'special':
      if (leagueProfile().founding) return profileDistributionDecision(s, next);
      // None in the fantasy draft's winter (1.6.0): the clubs have just drafted the whole league; and 강철야구 builds
      // its first team without the other clubs' players.
      if (isFantasyWinter(s, o.year) || (entering && u.settings.scenario === 'steel')) return null;
      // Our own special draft in our founding winter; later, the twelfth club's, where we protect our 20.
      if (!entering) return rivalProtectDecision(s, next);
      return { kind: 'specialDraft', lists: protectedLists(s, next), protectedCount: expansionTerms().specialDraft.protected, fee: expansionTerms().specialDraft.feePerPlayer };
    case 'check': {
      // The AI never cuts the user's club; over the limit (after foreign signings), the user chooses whom to release.
      const size = registeredIds(s, u.teamId).length;
      if (size <= rosterLimit(next)) return null;
      const domestic = registeredIds(s, u.teamId).filter((id) => !isForeign(s.players[id]!));
      // 2.0.41 (the user's request): this fall's draftees are not on the list (unless there are too few others).
      const fresh = (id: PlayerId) => s.players[id]!.origin.kind === 'draftClass' && s.players[id]!.origin.draftYear === next - 1;
      const release = size - rosterLimit(next);
      const others = domestic.filter((id) => !fresh(id));
      const candidates = others.length >= release ? others : domestic;
      return { kind: 'roster', candidates, release, limit: rosterLimit(next) };
    }
    case 'limits': {
      // 2.0.88 (the user's request): fewer foreign places next season (the board cut them): we choose whom to let go.
      const over = foreignOver(s, u.teamId, next);
      return over.regular || over.asia ? { kind: 'foreignCut', candidates: over.players.map((p) => p.id), regular: over.regular, asia: over.asia } : null;
    }
    case 'released': {
      // Every winter the user's club gets the first look at players the other clubs let go.
      if (space <= 0) return null;
      const candidates = o.released.map((id) => s.players[id]!).filter((p) => p && keepValue(p, next) >= 40);
      return candidates.length ? { kind: 'released', candidates: candidates.map((p) => p.id), max: space } : null;
    }
    case 'foreign': {
      // The AI clubs settle their own foreign players first, so the ones they let go can be signed.
      aiForeignRenewals(s, next);
      if (next < u.firstTeamYear) return null; // no foreign players in the futures year (NC precedent)
      // 2.0.37: our development foreign prospects first (an optional rule); then our own: re-sign or let go (V0.5);
      // the signing decision follows.
      // 2.0.42: a long-serving foreign player of ours who asks to naturalize comes first (naturalize.ts).
      return naturalizeDecision(s, next) ?? devForeignDecision(s, next) ?? foreignRenewDecision(s, next) ?? foreignSigningDecision(s, next);
    }
    default:
      return null;
  }
}

/** Club options on free-agent deals that end now, before the market opens (the market itself runs in the step). */
function faOptionsDecision(s: LeagueState, next: number): Decision | null {
  const due = clubOptionsDue(s, user(s).teamId, next);
  return due.length ? { kind: 'faOptions', rows: due.map((p) => ({ id: p.id, years: p.contract!.fa!.extra!.years, annual: p.contract!.fa!.extra!.annual })) } : null;
}

/** 2.0.37: our free agents a Japanese club is about to sign. */
function abroadDecision(s: LeagueState, next: number): Decision | null {
  const u = user(s);
  const rows = freeAgentsFor(s, next)
    .filter((p) => p.teamId === u.teamId && !staysHome(s, p.id, next))
    .map((p) => ({ p, deal: abroadDeal(s, p, next) }))
    .filter((x) => x.deal)
    .map(({ p, deal }) => ({ id: p.id, years: deal!.years, total: deal!.total, chance: persuadeAbroadChance(s, p, next), ...(deal!.league === 'mlb' ? { league: 'mlb' as const } : {}) }));
  return rows.length ? { kind: 'abroad', rows } : null;
}

/** The user's foreign players whose contracts end: what each asks to stay, and who is leaving anyway. */
export function foreignRenewDecision(s: LeagueState, next: number): Decision | null {
  const u = user(s);
  const ending = foreignOn(s, u.teamId).filter((p) => !p.contract?.salaries.some((x) => x.season >= next));
  if (!ending.length) return null;
  return {
    kind: 'foreignRenew',
    rows: ending.map((p) => ({ id: p.id, ask: foreignRenewalAsk(p, next), war: lastRecord(p, next - 1)?.war ?? 0, leaving: foreignLeaves(s, p, next) })),
  };
}

/**
 * While the free-agent market is open (V0.16): about what next season's foreign players will add to the payroll
 * budget, since they sign at the end of the winter, after the free agents — the asks of those whose deals end
 * and a typical new signing for each slot still open. Offers that leave no room for them leave the club short.
 */
export function foreignReserve(s: LeagueState, teamId: TeamId, next: number): number {
  const slots = foreignSlots(s, teamId, next);
  const all = foreignOn(s, teamId);
  const ending = all.filter((p) => !p.contract?.salaries.some((x) => x.season >= next));
  const taking = slotForeigners(s, teamId, next);
  const count = (asia: boolean) => taking.filter((p) => !!p.origin.asiaQuota === asia).length;
  const usd =
    ending.reduce((a, p) => a + foreignRenewalAsk(p, next), 0) +
    Math.max(0, slots.regular - count(false)) * OFFSEASON.foreign.newReserveUSD +
    Math.max(0, slots.asia - count(true)) * asiaQuotaValue('asiaQuotaCapUSD');
  return storedFromUsd(usd);
}

/** New foreign signings for the open slots, or null when every slot is filled. */
export function foreignSigningDecision(s: LeagueState, next: number): Decision | null {
  // 1.9.6: 1998–1999 of a history game: the tryout draft instead (tryout.ts).
  if (tryoutYear(next)) return runTryout(s, next, true);
  const u = user(s);
  const slots = foreignSlots(s, u.teamId, next);
  const have = slotForeigners(s, u.teamId, next);
  const regular = Math.min(foreignOwnershipRoom(s, u.teamId, next) ?? Infinity, Math.max(0, slots.regular - have.filter((p) => !p.origin.asiaQuota).length));
  const asia = Math.max(0, slots.asia - have.filter((p) => p.origin.asiaQuota).length);
  if (regular <= 0 && asia <= 0) return null;
  const candidates = foreignCandidates(s, next);
  // 1.9.6: under a history game's cap (12만 달러 to 2004, 30만 to 2013) everyone signs at his ask within it, no talks.
  const cap = historicForeignCap(next);
  if (cap) {
    for (const p of candidates) p.contract = foreignContract(clubContentEnabled()&&u.managementSince!==undefined?u.teamId:EXPANSION_ID, next, p.contract?.usd ?? { bonus: 0, salary: 0, options: 0 }, !!p.origin.asiaQuota, cap);
    return { kind: 'foreign', candidates: candidates.map((p) => p.id), regular, asia, round: 1 };
  }
  // 1.3.0: talks, not a price list (foreigntalks.ts): each one's ask, his club's fee, any offer elsewhere.
  const terms = Object.fromEntries(candidates.map((p) => [p.id, termsFor(s.seed, next, p, usdTotal(p.contract))]));
  return { kind: 'foreign', candidates: candidates.map((p) => p.id), regular, asia, terms, round: 1 };
}

setOffseasonHooks({ begin: yearlyGrant, draftSlots, decide, rookies: rookieBonusDecision, development: developmentDecision, auto: rivalStep });

// ── Resolving decisions ──────────────────────────────────────────────────────────────────────────

import { answerProfileRule5Return, canAcceptProfileRule5Return } from './profile-rule5-return';

export type DecisionInput =
  | { kind: 'rule5Return'; accept: boolean }
  | { kind: 'tryout'; ids: PlayerId[] }
  | { kind: 'draftPick'; id: PlayerId | null; pass?: boolean; prefer?: import('./offseason').DraftPrefer } // null: let the scouts pick (2.0.60: under the priority)
  /** 판타지 드래프트 (1.6.0): a player, or null for the scouts' pick; `autoUntil` hands our picks to the scouts through that round. */
  | { kind: 'fantasyPick'; id: PlayerId | null; autoUntil?: number }
  | { kind: 'specialDraft'; picks: Record<TeamId, PlayerId> }
  | { kind: 'released'; ids: PlayerId[] }
  | { kind: 'foreignCut'; ids: PlayerId[] }
  /** `offers`: what we offer each (1.3.0; his ask within the cap when missing). */
  | { kind: 'foreign'; ids: PlayerId[]; offers?: Record<PlayerId, ForeignOffer> }
  | { kind: 'roster'; ids: PlayerId[]; develop?: PlayerId[] }
  /** 2.0.37: the development foreign prospects we sign (devforeign.ts). */
  | { kind: 'devForeign'; ids: PlayerId[] }
  /** 2.0.42: watch the national team's deciding game or go on (the UI opens it; nothing changes in the league). */
  | { kind: 'nationalWatch'; answer: 'watch' | 'skip' }
  /** 2.0.42: back our foreign player's naturalization or not (naturalize.ts). */
  | { kind: 'naturalize'; answer: 'support' | 'decline' }
  /** 2.0.37: the free agents bound for Japan we try to talk round (abroad.ts). */
  | { kind: 'abroad'; persuade: PlayerId[] }
  /** The twelfth club (V0.9): its design, or null to vote it down when the board offers it. */
  | { kind: 'rival'; settings: RivalSettings | null; /** 2.0.43: the general manager takes the new club over (clubmove.ts). */ move?: boolean }
  | { kind: 'rivalProtect'; ids: PlayerId[] }
  /** 1.9.9: our vote on each motion, and the motion we put (an index into the options), if any. */
  | { kind: 'board'; votes: BoardVote[]; own: number | null }
  | { kind: 'profileBoard'; votes: BoardVote[]; own: number | null }
  | AnnualInput;

const isAnnualInput = (input: DecisionInput): input is AnnualInput => isAnnual(input.kind);
const nextSeasonOf = (s: LeagueState) => (s.offseason ? s.offseason.year + 1 : s.year + 1);

/** Next season's payroll, counting the renewal estimate for players whose salary is not set yet. */
export const projectedPayroll = (s: LeagueState, teamId: TeamId, season: number) => marketPayroll(s, teamId, season);

/** Checks a decision against the rules and the budget. Returns a message for the player, or null when it is fine. */
export function checkDecision(s: LeagueState, input: DecisionInput): string | null {
  const d = s.pending;
  const u = user(s);
  if (!d || d.kind !== input.kind) return __i18n_k("league.expansion.checkDecision.d443b36f");
  if (input.kind === 'rule5Return') {
    if (d.kind !== 'rule5Return' || typeof input.accept !== 'boolean' || s.profileMlbRule5Holds?.[d.id]?.from !== u.teamId) return __i18n_k('port.mlb.return.unavailable');
    return !input.accept || canAcceptProfileRule5Return(s, d.id) ? null : __i18n_k('port.mlb.return.capacity');
  }
  if (isAnnualInput(input)) return checkAnnual(s, d, input);
  const next = nextSeasonOf(s);
  const payrollAfter = (ids: PlayerId[]) => projectedPayroll(s, u.teamId, next) + ids.reduce((a, id) => a + (salaryIn(s.players[id]!, next) || renewSalary(s.players[id]!, next, s)), 0);
  switch (input.kind) {
    case 'naturalize':
      return input.answer === 'support' || input.answer === 'decline' ? null : __i18n_k("league.userclub.checkAnnual.db09d1ab");
    case 'nationalWatch':
      return input.answer === 'watch' || input.answer === 'skip' ? null : __i18n_k("league.userclub.checkAnnual.db09d1ab");
    case 'tryout':
    case 'released':
    case 'devForeign': {
      const dd = d as Extract<Decision, { kind: 'tryout' | 'released' | 'devForeign' }>;
      if(dd.kind==='released'&&dd.mergerDraft&&(input.ids.length!==dd.max||new Set(input.ids).size!==input.ids.length))return __i18n_k('port.content.scenario.mergerCount',{count:dd.max});
      if (input.ids.some((id) => !dd.candidates.includes(id))) return __i18n_k("league.expansion.checkDecision.98ce3a2b");
      if (input.ids.length > dd.max) return __i18n_k("league.expansion.checkDecision.3c960698", { max: dd.max });
      return null;
    }
    case 'profileBoard':
    case 'board': {
      const dd = d as Extract<Decision, { kind: 'board' | 'profileBoard' }>;
      if (input.votes.length !== dd.motions.length || input.votes.some((v) => v !== 'yes' && v !== 'no' && v !== 'abstain')) return __i18n_k("league.expansion.text.8e93d31b");
      if (input.own != null && !dd.options[input.own]) return __i18n_k("league.expansion.text.9d756aea");
      return null;
    }
    case 'fantasyPick': {
      const f = s.offseason?.fantasy;
      if (!f) return __i18n_k("league.expansion.checkDecision.3fa20ab1");
      if (input.id && s.league && s.league !== 'kbo' && f.pool.includes(input.id) && !profileFantasyPickAllowed(s, f, s.user!.teamId, s.players[input.id]!)) return __i18n_k('port.scenario.pickLimit');
      if (input.id && !f.pool.includes(input.id)) return __i18n_k("league.expansion.checkDecision.11dcd2b0");
      if (input.autoUntil != null && (!Number.isInteger(input.autoUntil) || input.autoUntil < 1)) return __i18n_k("league.expansion.checkDecision.67c59ed1");
      return null;
    }
    case 'draftPick': {
      const draft = currentProfileDraft(s);
      if (!draft) return __i18n_k("league.expansion.checkDecision.0ed089e1");
      if (input.pass && (!(d as Extract<Decision, { kind: 'draftPick' }>).canPass || input.id)) return draftMessage('invalidPick');
      if (input.id && !draft.pool.includes(input.id)) return __i18n_k("league.expansion.checkDecision.11dcd2b0");
      const eligible = (d as Extract<Decision, { kind: 'draftPick' }>).eligible;
      if (input.id && eligible && !eligible.includes(input.id)) return __i18n_k("league.expansion.text.ad8fb12b");
      if (input.prefer && ((input.prefer.role && !DRAFT_ROLES.includes(input.prefer.role)) || (input.prefer.path && !DRAFT_PATHS.includes(input.prefer.path)))) return __i18n_k("league.expansion.text.df63d8ec");
      return null;
    }
    case 'specialDraft': {
      const dd = d as Extract<Decision, { kind: 'specialDraft' }>;
      if (dd.distribution && Object.keys(input.picks).length !== 1) return draftMessage('mustPick');
      for (const [teamId, id] of Object.entries(input.picks)) if (!dd.lists[teamId]?.includes(id)) return __i18n_k("league.expansion.checkDecision.c53e54a2");
      const cost = Object.keys(input.picks).length * dd.fee;
      if (cost > u.fund) return __i18n_k("league.expansion.checkDecision.7fe7aebf", { value: cost / 10000 });
      if (cost > 0 && payrollAfter(Object.values(input.picks)) > u.payrollBudget) return __i18n_k("league.expansion.checkDecision.84d90a10");
      return null;
    }
    case 'foreignCut': {
      const dd = d as Extract<Decision, { kind: 'foreignCut' }>;
      if (input.ids.some((id) => !dd.candidates.includes(id))) return __i18n_k("league.expansion.checkDecision.98ce3a2b");
      const asia = input.ids.filter((id) => s.players[id]?.origin.asiaQuota).length;
      if (input.ids.length - asia !== dd.regular || asia !== dd.asia) return __i18n_k("league.expansion.text.253163a7", { regular: dd.regular, asia: dd.asia });
      return null;
    }
    case 'roster': {
      const dd = d as Extract<Decision, { kind: 'roster' }>;
      if (input.ids.some((id) => !dd.candidates.includes(id))) return __i18n_k("league.expansion.checkDecision.cbbbf8df");
      if (dd.retentionYear !== undefined) return new Set(input.ids).size !== input.ids.length || input.develop?.length ? draftMessage('invalidPick') : null;
      if (input.ids.length < dd.release) return __i18n_k("league.expansion.checkDecision.a1e081c4", { limit: dd.limit, release: dd.release });
      const develop = input.develop ?? [];
      if (develop.some((id) => !input.ids.includes(id))) return __i18n_k("league.expansion.checkDecision.22686096");
      // 2.0.50: no development contracts before there were any (a league that plays history).
      if (develop.length && developmentClosed(nextSeasonOf(s))) return developmentClosed(nextSeasonOf(s));
      // Only new conversions count: a club can already be over the cap through trades or the second draft.
      if (develop.length && developmentIds(s, u.teamId).length + develop.length > careerDevelopmentCap(s,u.teamId,OFFSEASON.development.cap)) return __i18n_k("league.expansion.checkDecision.bb840372", { cap: careerDevelopmentCap(s,u.teamId,OFFSEASON.development.cap) });
      return null;
    }
    case 'abroad': {
      const dd = d as Extract<Decision, { kind: 'abroad' }>;
      return input.persuade.every((id) => dd.rows.some((r) => r.id === id)) ? null : __i18n_k("league.expansion.checkDecision.98ce3a2b");
    }
    case 'rival':
      // 2.0.43: moving to the new club takes a club to move to, and a game that allows it (clubmove.ts).
      if (input.move && !input.settings) return __i18n_k("league.expansion.text.703b052f");
      return (input.move ? moveBlocked(s) : null) ?? checkRival(s, d as Extract<Decision, { kind: 'rival' }>, input.settings);
    case 'rivalProtect':
      return checkRivalProtect(d as Extract<Decision, { kind: 'rivalProtect' }>, input.ids);
    case 'foreign': {
      const room = foreignOwnershipRoom(s, u.teamId, next);
      if (room !== undefined && input.ids.length > room) return draftMessage('invalidPick');
      const dd = d as Extract<Decision, { kind: 'foreign' }>;
      if (input.ids.some((id) => !dd.candidates.includes(id))) return __i18n_k("league.expansion.checkDecision.98ce3a2b");
      const picked = input.ids.map((id) => s.players[id]!);
      if (picked.filter((p) => !p.origin.asiaQuota).length > dd.regular) return __i18n_k("league.expansion.checkDecision.96e5184c", { regular: dd.regular });
      if (picked.filter((p) => p.origin.asiaQuota).length > dd.asia) return __i18n_k("league.expansion.checkDecision.b5555ee3", { asia: dd.asia });
      let payroll = projectedPayroll(s, u.teamId, next),
        fees = 0;
      for (const p of picked) {
        const t = dd.terms?.[p.id];
        if (!t) {
          payroll += salaryIn(p, next);
          continue;
        }
        const o = input.offers?.[p.id] ?? suggestedOffer(t, newSigningCap(p));
        if (!(o.guaranteed > 0) || !(o.options >= 0)) return __i18n_k("league.expansion.checkDecision.4291e95d", { name: p.name });
        if (dealTotal(t, o) > newSigningCap(p)) return __i18n_k("league.expansion.checkDecision.b75d2c42", { name: p.name, usd: usd(newSigningCap(p)) });
        payroll += storedFromUsd(o.guaranteed);
        fees += storedFromUsd(t.fee);
      }
      if (input.ids.length && payroll > u.payrollBudget) return __i18n_k("league.expansion.checkDecision.84d90a10");
      if (fees > 0 && fees > u.fund) return __i18n_k("league.expansion.checkDecision.3db45ed5");
      return null;
    }
  }
}

/** Applies a checked decision and lets the game go on. Throws when the decision breaks a rule. */
export function resolveDecision(s: LeagueState, input: DecisionInput) {
  const problem = checkDecision(s, input);
  if (problem) throw new Error(problem);
  const u = user(s);
  const next = nextSeasonOf(s);
  const d = s.pending!;
  if(d.kind==='released'&&d.mergerDraft&&input.kind==='released'){finishMergerDraft(s,input.ids);return;}
  if (isAnnualInput(input)) {
    s.pending = resolveAnnual(s, d, input);
    if (!s.pending && s.offseason) advanceOffseason(s);
    return;
  }
  switch (input.kind) {
    case 'rule5Return':
      answerProfileRule5Return(s, (d as Extract<Decision, { kind: 'rule5Return' }>).id, input.accept);
      break;
    case 'tryout': {
      for (const id of input.ids) {
        const p = s.players[id]!;
        if (s.profileCash) {
          const date = profileCalendarDate(s);
          const signing = createProfileMinorSigning(s, p, u.teamId, date, 0);
          if (!p.career.length) p.proSince = Number(date.slice(0, 4));
          p.profileMinorPayroll = signing.minorPayroll;
          sign(s, p, u.teamId, signing.contract);
          const roster = s.rosters[u.teamId]!;
          roster[farmLevel().rosterKey] = roster[farmLevel().rosterKey].filter(playerId => playerId !== id);
          roster.third.push(id);
          continue;
        }
        const first = startYear() + 1;
        p.proSince = Math.max(p.proSince, first);
        sign(s, p, u.teamId, { teamId: u.teamId, kind: 'standard', signedIn: first - 1, signingBonus: 0, salaries: [{ season: first, amount: p.career.length ? renewSalary(p, first, s) : minimumSalaryFor(first) }] });
      }
      // Unchosen amateurs leave; unchosen released pros stay retired.
      for (const id of (d as Extract<Decision, { kind: 'tryout' }>).candidates) if (!input.ids.includes(id) && s.players[id]?.status === 'amateur') delete s.players[id];
      // 2.0.79 (the user's request: 첫해 코칭스태프를 직접): the founding staff are ours to choose — the posts' candidates,
      // no buyout of the staff the club was set up with (whoever is not replaced stays on a new deal).
      const staff = foundingStaffDecision(s);
      if (staff) {
        s.pending = staff;
        return;
      }
      break;
    }
    case 'draftPick': {
      const draft = currentProfileDraft(s)!;
      // 2.0.60: the priority stays for the draft's later picks.
      if (input.prefer) {
        const pr = { ...(input.prefer.role ? { role: input.prefer.role } : {}), ...(input.prefer.path ? { path: input.prefer.path } : {}) };
        if (pr.role || pr.path) draft.prefer = pr;
        else delete draft.prefer;
      }
      // No one picked: the scouts' choice (for a territorial pick, the region's best), under the priority.
      submitDraftPick(s, draft, input.id ? s.players[input.id]! : null, input.pass ?? false);
      break;
    }
    case 'fantasyPick': {
      const f = s.offseason!.fantasy!;
      if (input.autoUntil) f.autoUntil = input.autoUntil;
      const p = input.id ? s.players[input.id]! : aiFantasyChoice(s, f, u.teamId);
      if (p) makeFantasyPick(s, f, p);
      break;
    }
    case 'specialDraft': {
      if ((d as Extract<Decision, { kind: 'specialDraft' }>).distribution) {
        const then = submitProfileDistribution(s, input.picks, next);
        if (then) { s.pending = then; return; }
        break;
      }
      const fee = (d as Extract<Decision, { kind: 'specialDraft' }>).fee;
      for (const [teamId, id] of Object.entries(input.picks)) {
        const p = s.players[id]!;
        removeFromRoster(s, p);
        noteMove(s, p, 'special', p.teamId, u.teamId);
        p.teamId = u.teamId;
        if (p.contract) p.contract.teamId = u.teamId;
        s.rosters[u.teamId]![farmLevel().rosterKey].push(p.id);
        spend(s, __i18n_k("league.expansion.resolveDecision.306fab83", { short: s.teams.find((t) => t.id === teamId)?.short, name: p.name }), fee);
      }
      break;
    }
    case 'released':
      for (const id of input.ids) {
        const p = s.players[id]!;
        sign(s, p, u.teamId, { teamId: u.teamId, kind: 'standard', signedIn: next - 1, signingBonus: 0, salaries: [{ season: next, amount: renewSalary(p, next, s) }] });
        noteMove(s, p, 'signReleased', null, u.teamId);
      }
      if (s.offseason) s.offseason.released = s.offseason.released.filter((id) => !input.ids.includes(id));
      break;
    case 'rival':
      resolveRival(s, d as Extract<Decision, { kind: 'rival' }>, input.settings);
      if (input.move && input.settings && s.twelve) moveToClub(s, s.twelve.teamId, s.twelve.founded, input.settings, s.twelve.firstTeam);
      break;
    case 'profileBoard':
      resolveProfileBoard(s, d as Extract<Decision, { kind: 'profileBoard' }>, input.votes, input.own);
      break;
    case 'board':
      resolveBoard(s, d as Extract<Decision, { kind: 'board' }>, input.votes, input.own);
      break;
    case 'rivalProtect':
      resolveRivalProtect(s, d as Extract<Decision, { kind: 'rivalProtect' }>, input.ids);
      break;
    case 'foreignCut':
      for (const id of input.ids) cutForeigner(s, s.players[id]!, next);
      break;
    case 'roster':
      if ((d as Extract<Decision, { kind: 'roster' }>).retentionYear !== undefined) {
        const year = (d as Extract<Decision, { kind: 'roster' }>).retentionYear!;
        (s.profileRetentionPlans ??= {})[`${year}:${u.teamId}`] = { year, teamId: u.teamId, submittedOn: profileCalendarDate(s), release: [...input.ids] };
        break;
      }
      // Released players join the pool other clubs look at; the rest retire. Some stay as development players.
      for (const id of input.ids) {
        const p = s.players[id]!;
        if (input.develop?.includes(id)) {
          p.contract = developmentContract(u.teamId, next);
          continue;
        }
        removeFromRoster(s, p);
        noteMove(s, p, 'release', p.teamId, null);
        p.teamId = null;
        s.offseason?.released.push(id);
      }
      break;
    case 'abroad': {
      const dd = d as Extract<Decision, { kind: 'abroad' }>;
      japanPersuasion(s, dd.rows.map((r) => r.id), input.persuade, next);
      const then = faOptionsDecision(s, next);
      if (then) {
        s.pending = then;
        return;
      }
      break;
    }
    case 'nationalWatch':
      break;
    case 'naturalize': {
      resolveNaturalize(s, d as Extract<Decision, { kind: 'naturalize' }>, input.answer, next);
      // Then the rest of the foreign step (a backed player frees a place).
      const then = devForeignDecision(s, next) ?? foreignRenewDecision(s, next) ?? foreignSigningDecision(s, next);
      if (then) {
        s.pending = then;
        return;
      }
      break;
    }
    case 'devForeign': {
      resolveDevForeign(s, d as Extract<Decision, { kind: 'devForeign' }>, input.ids, next);
      // Then our regular foreign players: re-sign or let go, and the signings.
      const then = foreignRenewDecision(s, next) ?? foreignSigningDecision(s, next);
      if (then) {
        s.pending = then;
        return;
      }
      break;
    }
    case 'foreign': {
      const again = resolveForeign(s, d as Extract<Decision, { kind: 'foreign' }>, input, next);
      // Another round of talks while slots are open and someone is still talking (1.3.0).
      if (again) {
        s.pending = again;
        return;
      }
      break;
    }
  }
  s.pending = null;
  if (s.offseason) advanceOffseason(s);
  else if (['draftPick', 'rule5Return', 'developmentRights', ...(leagueProfile().majorRoster ? ['rookieBonus'] : [])].includes(d.kind) && leagueProfile().calendar) runProfileCalendarEvents(s, profileCalendarDate(s));
}

/** 2.0.79: the founding winter's staff choice (staffDecision), with nothing to buy out. */
function foundingStaffDecision(s: LeagueState): Decision | null {
  const u = s.user;
  if (!u || u.staffSeen) return null;
  const d = staffDecision(s, s.year);
  if (!d || d.kind !== 'staff') return null;
  return { ...d, rows: d.rows.map((r) => ({ ...r, expiring: true, buyout: 0 })), founding: true };
}

/** The cap on a new foreign signing, transfer fee included (RULES.md §5). */
export const newSigningCap = (p: Player) => (p.origin.asiaQuota ? asiaQuotaValue('asiaQuotaCapUSD') : foreignNewCapUsd());

/** A round of foreign talks (1.3.0): the offered answer, the others may sign elsewhere; the next round, or null when the
    talks are over (every slot filled, nobody left, or three rounds). */
function resolveForeign(s: LeagueState, dd: Extract<Decision, { kind: 'foreign' }>, input: Extract<DecisionInput, { kind: 'foreign' }>, next: number): Decision | null {
  const u = user(s);
  const round = dd.round ?? 1;
  // 1.9.6: a turn in the tryout draft: our pick (or none), then the clubs after us up to our next turn.
  if (dd.tryout) {
    const t = openTryout(s, next);
    takeTryoutPick(s, t, u.teamId, round, input.ids[0] ?? null);
    return runTryout(s, next, true);
  }
  const log: string[] = [];
  const talking = new Set(dd.candidates);
  const signed: Player[] = [];
  const drop = (id: PlayerId) => {
    talking.delete(id);
    // New faces go away; KBO-experienced players stay on the market for the other clubs.
    if (poolEntry(s, id)) s.players[id]!.contract = null;
    else delete s.players[id];
  };
  for (const id of input.ids) {
    const p = s.players[id]!;
    const t = dd.terms?.[id];
    if (!t) {
      // A decision from before the talks: signed as listed.
      leavePool(s, id);
      sign(s, p, u.teamId, p.contract);
      talking.delete(id);
      signed.push(p);
      continue;
    }
    const offer = input.offers?.[id] ?? suggestedOffer(t, newSigningCap(p));
    const answer = reply(t, offer, round, `${s.seed}|foreign-talk|${next}|${id}|${round}`);
    if (answer.kind === 'accept') {
      // 2.0.28: a new face fails his medical now and then (rarely), and the deal is off.
      if (!poolEntry(s, id) && hashUnit(`${s.seed}|medical|${next}|${id}`) < FOREIGN_TROUBLE.medical) {
        log.push(__i18n_k("league.expansion.text.ac3100e6", { name: p.name }));
        addAlert(s, { id: `medical-${next}-${id}`, date: `${next - 1}-12-20`, kind: 'scandal', title: __i18n_k("league.expansion.text.9c95283a", { name: p.name }), lines: [__i18n_k("league.expansion.text.97b8c8ab"), __i18n_k("league.expansion.text.a1c00e68")], tone: 'bad', players: [] });
        drop(id);
        continue;
      }
      const bonus = Math.round((offer.guaranteed * 0.2) / 10_000) * 10_000;
      const c = foreignContract(u.teamId, next, { bonus, salary: offer.guaranteed - bonus, options: offer.options }, !!p.origin.asiaQuota, newSigningCap(p));
      if (t.fee) {
        c.usd!.fee = t.fee;
        const won = storedFromUsd(t.fee);
        u.fund -= won;
        u.ledger.push({ year: next - 1, label: __i18n_k("league.expansion.resolveForeign.label.7bfb281d", { name: p.name }), amount: -won });
      }
      leavePool(s, id);
      sign(s, p, u.teamId, c);
      talking.delete(id);
      signed.push(p);
      log.push(__i18n_k("league.expansion.resolveForeign.bb2ee22c", { name: p.name, usd: usd(offer.guaranteed), value: offer.options ? __i18n_k("league.expansion.resolveForeign.7aade862", { usd: usd(offer.options) }) : '', value2: t.fee ? __i18n_k("league.expansion.resolveForeign.133dce41", { usd: usd(t.fee) }) : '' }));
    } else if (answer.kind === 'counter') {
      t.counter = answer.amount;
      t.last = 'counter';
      log.push(__i18n_k("league.expansion.resolveForeign.794d9cc2", { name: p.name, usd: usd(answer.amount) }));
    } else {
      log.push(__i18n_k("league.expansion.resolveForeign.3cdf40a5", { name: p.name }));
      drop(id);
    }
  }
  for (const line of log) (u.log ??= []).push({ year: next - 1, text: __i18n_k("league.expansion.resolveForeign.text.e8959e05", { round: round, line: line }) });
  // Those we did not talk to this round may sign somewhere else (on the talks' screen only).
  for (const id of [...talking]) {
    const t = dd.terms?.[id];
    if (!t || input.ids.includes(id)) continue;
    if (signsElsewhere(t, `${s.seed}|foreign-elsewhere|${next}|${id}|${round}`)) {
      log.push(__i18n_k("league.expansion.resolveForeign.bda6babd", { name: s.players[id]!.name, value: t.rival?.label ?? __i18n_k("league.expansion.resolveForeign.c094ff4c") }));
      drop(id);
    }
  }
  const regular = dd.regular - signed.filter((p) => !p.origin.asiaQuota).length;
  const asia = dd.asia - signed.filter((p) => p.origin.asiaQuota).length;
  const left = [...talking];
  const wanted = left.some((id) => (s.players[id]!.origin.asiaQuota ? asia > 0 : regular > 0));
  // No offer at all ends the talks.
  if (dd.terms && input.ids.length && round < FOREIGN_TALKS.rounds && wanted) return { kind: 'foreign', candidates: left, regular, asia, terms: Object.fromEntries(left.map((id) => [id, dd.terms![id]!])), round: round + 1, log };
  for (const id of left) drop(id);
  return null;
}

/** What the scouts would choose, for an "auto" button and for tests. */
export function autoDecision(s: LeagueState): DecisionInput | null {
  const d = s.pending;
  if (!d || !s.user) return null;
  if (isAnnual(d.kind)) return autoAnnual(s, d);
  const next = nextSeasonOf(s);
  const best = (ids: PlayerId[], n: number) => [...ids].sort((a, b) => keepValue(s.players[b]!, next) - keepValue(s.players[a]!, next)).slice(0, Math.max(0, n));
  switch (d.kind) {
    case 'rule5Return': return { kind: 'rule5Return', accept: canAcceptProfileRule5Return(s, d.id) };
    case 'profileBoard':
      return { kind: 'profileBoard', votes: d.expected.map(row => row[s.user!.teamId] ?? 'abstain'), own: null };
    case 'board':
      return { kind: 'board', votes: autoBoard(s, d), own: null };
    case 'tryout':
      return { kind: 'tryout', ids: best(d.candidates, 12) };
    case 'draftPick':
      return { kind: 'draftPick', id: null };
    case 'fantasyPick':
      return { kind: 'fantasyPick', id: null };
    case 'released':
      return { kind: 'released', ids: best(d.candidates, d.mergerDraft?d.max:Math.min(d.max, 5)) };
    case 'devForeign':
      return { kind: 'devForeign', ids: autoDevForeign(s, d) };
    case 'naturalize':
      return { kind: 'naturalize', answer: autoNaturalize(s, d, next) };
    case 'nationalWatch':
      return { kind: 'nationalWatch', answer: 'skip' };
    case 'abroad':
      // Worth a try: a word costs nothing.
      return { kind: 'abroad', persuade: d.rows.map((r) => r.id) };
    case 'specialDraft': {
      // Best unprotected player from each club, best clubs' picks first, while money and payroll allow.
      const options = Object.entries(d.lists)
        .map(([teamId, ids]) => [teamId, best(ids, 1)[0]] as const)
        .filter((x): x is readonly [TeamId, PlayerId] => !!x[1])
        .sort((a, b) => keepValue(s.players[b[1]]!, next) - keepValue(s.players[a[1]]!, next));
      if (d.distribution) return { kind: 'specialDraft', picks: options[0] ? { [options[0][0]]: options[0][1] } : {} };
      const picks: Record<TeamId, PlayerId> = {};
      for (const [teamId, id] of options) if (checkDecision(s, { kind: 'specialDraft', picks: { ...picks, [teamId]: id } }) === null) picks[teamId] = id;
      return { kind: 'specialDraft', picks };
    }
    case 'roster':
      return { kind: 'roster', ids: [...d.candidates].sort((a, b) => keepValue(s.players[a]!, next) - keepValue(s.players[b]!, next)).slice(0, d.release) };
    case 'foreignCut': {
      // The least valuable of each kind (as the other clubs choose).
      const least = (asia: boolean, n: number) =>
        d.candidates
          .filter((id) => !!s.players[id]!.origin.asiaQuota === asia)
          .sort((a, b) => currentValue(s.players[a]!) - currentValue(s.players[b]!) || a.localeCompare(b))
          .slice(0, n);
      return { kind: 'foreignCut', ids: [...least(false, d.regular), ...least(true, d.asia)] };
    }
    case 'rival':
      return { kind: 'rival', settings: d.suggestion };
    case 'rivalProtect':
      return { kind: 'rivalProtect', ids: autoProtect(s, d, next) };
    case 'foreign': {
      const cands = d.candidates.map((id) => s.players[id]!);
      const pick = (asia: boolean, pitcher: boolean | null, n: number) =>
        cands
          .filter((p) => !!p.origin.asiaQuota === asia && (pitcher === null || isPitcher(p) === pitcher))
          .sort((a, b) => b.scouting.current - a.scouting.current)
          .slice(0, n)
          .map((p) => p.id);
      const pitchers = Math.min(2, d.regular);
      const wanted = [...pick(false, true, pitchers), ...pick(false, false, d.regular - pitchers), ...pick(true, null, d.asia)];
      const ids: PlayerId[] = [];
      // Within the budget and the foreign salary cap (V0.7.8).
      const next = nextSeasonOf(s);
      const underCap = (trial: PlayerId[]) => {
        const staying = capPlayers(s, user(s).teamId, next);
        const adding = trial.map((x) => s.players[x]!).filter((p) => !p.origin.asiaQuota);
        return foreignCost([...staying, ...adding]) <= foreignCap(s, user(s).teamId, next, [...staying, ...adding]);
      };
      // His ask within the cap (or his counter), no options.
      const offers: Record<PlayerId, ForeignOffer> = {};
      for (const id of wanted) {
        const t = d.terms?.[id];
        if (t) offers[id] = suggestedOffer(t, newSigningCap(s.players[id]!));
        if (checkDecision(s, { kind: 'foreign', ids: [...ids, id], offers }) === null && underCap([...ids, id])) ids.push(id);
      }
      return { kind: 'foreign', ids, offers: Object.fromEntries(ids.filter((id) => offers[id]).map((id) => [id, offers[id]!])) };
    }
    default:
      return null;
  }
}

import { currentProfileDraft, profileCalendarDate } from './profile-calendar';
import { retentionCandidates, recommendedRetentionCuts } from './profile-organization';

import { runProfileCalendarEvents } from './profile-calendar-events';
