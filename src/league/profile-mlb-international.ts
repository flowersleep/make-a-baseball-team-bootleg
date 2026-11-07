import { draftContracts } from '../draftroom';
import { invalidateMajorOwnership } from './profile-ownership-scope';
import type { PlayerId, TeamId } from '../model/types';
import { MLB_CLUBS } from '../rules/profiles/mlb-clubs';
import { mlbInternationalDates, mlbYearDates } from '../rules/profiles/mlb-calendar';
import { chargeUSInternationalPool, remainingUSInternationalPool, usInternationalWindow, type USInternationalPool, type USInternationalRegistration } from '../leagues/us/amateur-rules';
import { US_DI1_POOLS } from '../leagues/us/international-pools';
import { usInitialCompetitiveBalanceRound } from '../leagues/us/club-classification';
import { generateUSProspectSupply } from '../leagues/us/prospect-supply';
import { prepareUSRecruitmentProspects } from '../leagues/us/recruitment-factory';
import { createProfileMinorSigning } from './profile-service-contracts';
import { syncProfileCashMirror } from './profile-cash-state';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import type { ProfileCashBook } from './profile-cash-book';
import { mlbRookieReplacement, mlbWeakestReplaceableMinor, releaseMlbRookieReplacement } from './profile-mlb-draft-roster';
import { keepValue } from './players';
import { orgIds, type LeagueState } from './state';
import { leagueProfile } from '../rules/profile';

export interface ProfileMlbInternational {
  year: number;
  openedOn: string;
  closedOn?: string;
  completed: string[];
  pools: Record<TeamId, USInternationalPool>;
  prospects: Record<PlayerId, { askUSD: number; registration: USInternationalRegistration }>;
  refused: Record<TeamId, PlayerId[]>;
  signings: Record<PlayerId, { clubId: TeamId; date: string; bonusUSD: number; chargedUSD: number }>;
}

function openInternational(s: LeagueState, year: number, date: string): ProfileMlbInternational {
  const prepared = prepareUSRecruitmentProspects(generateUSProspectSupply(s.seed, year, s.teams.length, 0, 'international'));
  const pools = Object.fromEntries(s.teams.map(team => {
    const original = MLB_CLUBS.find(club => club.id === team.id);
    const group = original ? usInitialCompetitiveBalanceRound(original.sourceId) : null;
    return [team.id, { initialUSD: US_DI1_POOLS[group ?? 'ordinary'], acquiredUSD: 0, tradedAwayUSD: 0, chargedUSD: 0 }];
  }));
  const market: ProfileMlbInternational = { year, openedOn: date, completed: [], pools, prospects: {}, refused: {}, signings: {} };
  for (const prospect of prepared.international) {
    const p = prospect.player;
    p.origin.entryEligibility = prospect.eligibility;
    p.origin.sourceAmateurIntent = prospect.negotiationIntent;
    market.prospects[p.id] = { askUSD: prospect.askUSD, registration: prospect.registration! };
    s.players[p.id] = p;
  }
  return market;
}

export function profileInternationalRemaining(market: ProfileMlbInternational, teamId: TeamId): number {
  const pool = market.pools[teamId];
  return pool ? remainingUSInternationalPool(pool) : 0;
}

function internationalPlan(s: LeagueState, market: ProfileMlbInternational, clubId: TeamId, id: PlayerId, date: string) {
  const candidate = market.prospects[id], player = s.players[id], pool = market.pools[clubId], runtime = s.profileCash;
  const limit = leagueProfile().majorRoster?.organizationLimit;
  if (!candidate || !runtime || !limit || !pool || market.closedOn || market.signings[id] || market.refused[clubId]?.includes(id) ||
      date < market.openedOn || !usInternationalWindow(date, candidate.registration) ||
      !player || player.status !== 'amateur' || player.teamId || player.contract) return undefined;
  if ((profileMlbCpuAcquisitionCash(s, clubId, date) ?? 0) < candidate.askUSD / 1_000 ||
      candidate.askUSD > 10_000 && candidate.askUSD > remainingUSInternationalPool(pool)) return undefined;
  const owned = orgIds(s, clubId).length;
  const replacement = owned === limit ? mlbRookieReplacement(s, clubId, player, market.year) : undefined;
  if (owned > limit || owned === limit && !replacement) return undefined;
  return { candidate, player, replacement, pool: chargeUSInternationalPool(pool, candidate.askUSD), runtime };
}

export function canSignProfileInternational(s: LeagueState, market: ProfileMlbInternational, clubId: TeamId, id: PlayerId, date: string): boolean {
  return !!internationalPlan(s, market, clubId, id, date);
}

export function signProfileInternational(s: LeagueState, market: ProfileMlbInternational, clubId: TeamId, id: PlayerId, date: string): boolean {
  const plan = internationalPlan(s, market, clubId, id, date);
  if (!plan) return false;
  const { candidate, player, replacement, pool, runtime } = plan;
  const bonus = candidate.askUSD / 1_000, policy = leagueProfile().contracts!.salary.rookieBonus.negotiation;
  const response = draftContracts.respond({ id, intent: player.origin.sourceAmateurIntent ?? null }, bonus / policy.responseUnit, bonus / policy.responseUnit,
    clubId === s.user?.teamId ? s.user.settings.difficulty : 'normal', false, `${s.seed}|profile-international|${market.year}|${clubId}`);
  if (response.result !== 'signed') {
    (market.refused[clubId] ??= []).push(id);
    return false;
  }
  const signing = createProfileMinorSigning(s, player, clubId, date, bonus);
  const payment = `international:${market.year}:${id}`;
  applyProfileRuntimePayment(runtime, {
    id: payment, kind: 'payment', basis: 'actual', date, accountingYear: market.year, category: 'international-signing-bonus',
    evidenceRef: payment, fromClubId: clubId, admission: 'elective', amountCents: candidate.askUSD * 100,
  });
  if (replacement) releaseMlbRookieReplacement(s, replacement, date);
  invalidateMajorOwnership(s);
  player.status = 'active';
  player.teamId = clubId;
  player.proSince = market.year;
  player.contract = signing.contract;
  player.profileMinorPayroll = signing.minorPayroll;
  s.rosters[clubId]!.third.push(id);
  market.signings[id] = { clubId, date, bonusUSD: candidate.askUSD, chargedUSD: pool.chargedUSD - market.pools[clubId]!.chargedUSD };
  market.pools[clubId] = pool;
  syncProfileCashMirror(s);
  return true;
}

/** In the simpler profile each CPU club can submit one asking-price offer per scheduled round. */
export function runProfileInternational(s: LeagueState, date: string): void {
  if (!s.profileCash || !s.user || s.profileHistory) return;
  const year = Number(date.slice(0, 4)), dates = mlbYearDates(year);
  if (date < dates.internationalOpensOn) return;
  const books = s.profileMlbInternational ??= {};
  if (date > dates.internationalClosesOn) {
    const market = books[year];
    if (!market || market.closedOn) return;
    for (const id of Object.keys(market.prospects)) if (!market.signings[id]) delete s.players[id];
    market.closedOn = date;
    return;
  }
  const market = books[year] ??= openInternational(s, year, date);
  if (!mlbInternationalDates(year).includes(date) || market.completed.includes(date)) return;
  const limit = leagueProfile().majorRoster!.organizationLimit;
  const prospects = Object.entries(market.prospects);
  const values = new Map<string, number>();
  const prospectValue = (id: string) => {
    let value = values.get(id);
    if (value === undefined) { value = keepValue(s.players[id]!, year); values.set(id, value); }
    return value;
  };
  for (const club of s.teams) {
    if (club.id === s.user.teamId) continue;
    const left = profileInternationalRemaining(market, club.id);
    const owned = orgIds(s, club.id).length;
    const replacement = owned === limit ? mlbWeakestReplaceableMinor(s, club.id, year) : undefined;
    if (owned > limit || owned === limit && !replacement) continue;
    const threshold = replacement ? keepValue(replacement, year) : -Infinity;
    // These offers are synchronous. A candidate's public grade cannot change between
    // clubs; calculate a budget only if an available candidate can improve this roster.
    let cash: number | undefined;
    const candidate = prospects.find(([id, p]) => !market.signings[id] && !market.refused[club.id]?.includes(id) &&
      (p.askUSD <= 10_000 || p.askUSD <= left) && prospectValue(id) > threshold &&
      p.askUSD <= (cash ??= (profileMlbCpuAcquisitionCash(s, club.id, date) ?? 0) * 1_000));
    if (candidate) signProfileInternational(s, market, club.id, candidate[0], date);
  }
  market.completed.push(date);
}

export function profileInternationalCashProblem(markets: Record<number, ProfileMlbInternational>, cash: ProfileCashBook): string | null {
  try {
    const receipts = new Set<string>();
    for (const [key, market] of Object.entries(markets)) {
      const dates = mlbInternationalDates(market.year).filter(date => date >= market.openedOn);
      if (key !== String(market.year) || market.completed.some((date, index) => date !== dates[index]) ||
          (market.closedOn && market.closedOn <= mlbYearDates(market.year).internationalClosesOn)) {
        return 'International signing calendar disagrees with the saved window';
      }
      const totals: Record<TeamId, number> = {};
      for (const [id, signing] of Object.entries(market.signings)) {
        const p = market.prospects[id], receiptId = `international:${market.year}:${id}`;
        const receipt = cash.operations[receiptId], operation = receipt?.request;
        if (!p || !market.pools[signing.clubId] || !usInternationalWindow(signing.date, p.registration) ||
            signing.date < market.openedOn || signing.bonusUSD !== p.askUSD ||
            signing.chargedUSD !== (p.askUSD <= 10_000 ? 0 : p.askUSD) || receipt?.status !== 'paid' ||
            receipt.paidOn !== signing.date || receipt.paidCents !== signing.bonusUSD * 100 ||
            operation?.kind !== 'payment' || operation.fromClubId !== signing.clubId ||
            operation.category !== 'international-signing-bonus' || operation.evidenceRef !== receiptId) {
          return 'International signing disagrees with its actual payment';
        }
        totals[signing.clubId] = (totals[signing.clubId] ?? 0) + signing.chargedUSD;
        receipts.add(receiptId);
      }
      for (const [id, pool] of Object.entries(market.pools)) {
        if (remainingUSInternationalPool(pool) < 0 || pool.chargedUSD !== (totals[id] ?? 0)) return 'International bonus pool does not reconcile';
      }
    }
    if (Object.values(cash.operations).some(({ request }) => request.category === 'international-signing-bonus' && !receipts.has(request.id))) {
      return 'Actual international signing is missing from its market';
    }
    return null;
  } catch { return 'Malformed international signing evidence'; }
}
