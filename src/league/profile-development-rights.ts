import type { Contract, Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile, minimumSalaryFor } from '../rules/profile';
import { offerValue, wouldStart } from './fa';
import { farmLevel } from './farm';
import type { LeagueState } from './state';
import { traitsOf } from './traits';
import { FA } from './tuning';
import { keepValue } from './players';
import { addCalendarDays } from './profile-calendar';
import { profileActivityBlocked } from './profile-registration';
import { profilePlannedPayroll, profilePayrollBudget, profileSigningRoom } from './profile-organization';
import { noteProfileFreeContract, profileDevelopmentAsk } from './profile-development';
import { removeFromRoster } from './offseason';
import { profileDomesticFaReserved } from './profile-free-agency';

export interface ProfileDevelopmentTenure {
  firstSeason: number; startedOn?: string; observedSeasons: number[];
  previousRegistered: boolean; annualFreeContract: boolean;
  /** No fabricated starting date or years for a restored player with no contract trail. */
  unknownBefore: boolean;
  priorPeriods?: { firstSeason: number; startedOn?: string; observedSeasons: number[]; annualFreeContract: boolean }[];
}
export interface ProfileDevelopmentOffer { teamId: TeamId; kind: 'registered' | 'development'; annual: number; offeredOn: string }
export interface ProfileDevelopmentRight {
  id: PlayerId; year: number; from: TeamId;
  reason: 'three-seasons' | 'annual' | 'former-registered';
  openedOn: string; publicationOn: string; negotiableOn: string; automaticOn: string;
  priorContract: Contract; ask: number; loyalty: number; unknownBefore: boolean;
  offers: Record<TeamId, ProfileDevelopmentOffer>;
  /** Missing means the user has not finished reviewing this player's proposals. */
  userReviewedOn?: string;
  outcome?: 'retained' | 'registered' | 'released' | 'signed' | 'superseded';
  supersededBy?: 'missing-player' | 'retired' | 'ownership-change' | 'new-contract' | 'fa-declaration';
  decidedOn?: string; selected?: ProfileDevelopmentOffer;
  values?: { teamId: TeamId; value: number; legal: boolean }[];
  /** The old club's current-year pay survives the loss of reserve rights. */
  guaranteedPay?: { teamId: TeamId; season: number; amount: number };
}
export const developmentRenewalPolicy = () => leagueProfile().registration?.development.renewal;

/** Only an actual saved contract creates an exact starting date. Subsequent renewals retain its tenure. */
export function noteProfileDevelopmentStart(s: LeagueState, p: Player, date: string, season: number, previousRegistered = false): void {
  const policy = developmentRenewalPolicy();
  if (!policy || p.contract?.kind !== 'development') return;
  addCalendarDays(date, 0);
  const firstSeason = Number(date.slice(0, 4)) === season && date.slice(5) >= policy.firstSeasonCutoff ? season + 1 : season;
  const prior = (s.profileDevelopmentTenures ??= {})[p.id];
  if (prior) {
    if (previousRegistered && prior.startedOn !== date) {
      (prior.priorPeriods ??= []).push({ firstSeason: prior.firstSeason, startedOn: prior.startedOn, observedSeasons: [...prior.observedSeasons], annualFreeContract: prior.annualFreeContract });
      Object.assign(prior, { firstSeason, startedOn: date, observedSeasons: [], previousRegistered: true, annualFreeContract: false, unknownBefore: false });
    } else prior.previousRegistered ||= previousRegistered;
    return;
  }
  s.profileDevelopmentTenures[p.id] = { firstSeason, startedOn: date, observedSeasons: [], previousRegistered, annualFreeContract: false, unknownBefore: false };
}

/** A known recorded contract year is usable; missing earlier development history is explicitly unknown. */
function tenureOf(s: LeagueState, p: Player, year: number): ProfileDevelopmentTenure {
  const book = s.profileDevelopmentTenures ??= {};
  if (!book[p.id]) {
    const signed = s.profileDevelopmentContracts?.filter((row) => row.id === p.id).sort((a, b) => a.signedOn.localeCompare(b.signedOn))[0];
    const rookie = s.profileDraftRights?.[p.id];
    if (signed) noteProfileDevelopmentStart(s, p, signed.signedOn, signed.season, signed.previousRegistered);
    else if (rookie?.state === 'signed' && rookie.kind === 'development' && rookie.signedOn) noteProfileDevelopmentStart(s, p, rookie.signedOn, rookie.draftYear + 1);
    else book[p.id] = { firstSeason: year, observedSeasons: [], previousRegistered: s.profileFreeContracts?.some((row) => row.id === p.id && row.previousRegistered) ?? false,
      annualFreeContract: false, unknownBefore: true };
  }
  const tenure = book[p.id]!;
  if (year >= tenure.firstSeason && !tenure.observedSeasons.includes(year)) tenure.observedSeasons.push(year);
  return tenure;
}

/** Saved trait, original FA loyalty interval; no extra coin flip or refusal probability. */
export function developmentOfferValue(right: Pick<ProfileDevelopmentRight, 'from' | 'loyalty'>, offer: ProfileDevelopmentOffer): number {
  const value = offerValue({ years: 1, annual: offer.annual, bonus: 0, options: 0 });
  return value * (offer.teamId === right.from ? 1 + right.loyalty : 1);
}

export function developmentOfferProblem(s: LeagueState, right: ProfileDevelopmentRight, offer: ProfileDevelopmentOffer): string | null {
  const p = s.players[right.id], next = right.year + 1;
  if (right.outcome || !p || p.teamId !== right.from || p.contract?.kind !== 'development' || !s.rosters[offer.teamId]) return 'unavailable';
  const minimum = offer.kind === 'registered' ? minimumSalaryFor(next) : leagueProfile().registration!.development.minimumSalary;
  if (!Number.isFinite(offer.annual) || offer.annual < minimum || offer.offeredOn < right.openedOn || offer.offeredOn > right.automaticOn) return 'terms';
  if (offer.kind === 'registered' && profileSigningRoom(s, offer.teamId, right.year, offer.teamId === s.user?.teamId) < 1) return 'roster';
  if (profilePlannedPayroll(s, offer.teamId, next, [p.id]) + offer.annual > profilePayrollBudget(s, offer.teamId)) return 'budget';
  return null;
}

export function setProfileDevelopmentOffer(s: LeagueState, right: ProfileDevelopmentRight, offer: ProfileDevelopmentOffer | null, teamId = s.user?.teamId): void {
  if (!teamId || right.outcome) throw new Error('Invalid development proposal');
  if (offer) {
    if (offer.teamId !== teamId) throw new Error('Wrong development proposal club');
    const problem = developmentOfferProblem(s, right, offer);
    if (problem) throw new Error(`Development proposal: ${problem}`);
    right.offers[teamId] = { ...offer };
  } else delete right.offers[teamId];
}

/** Explicit review is separate from an offer: passing must not create a contract on behalf of the user. */
export function reviewProfileDevelopmentRight(s: LeagueState, right: ProfileDevelopmentRight, date: string): void {
  if (!s.user || right.outcome || date < right.openedOn || date > right.automaticOn) throw new Error('Invalid development review');
  right.userReviewedOn = date;
}

/** CPU continuation uses the existing pool ask; outside registered bids use the original FA upper offer multiplier. */
export function suggestedDevelopmentOffer(s: LeagueState, right: ProfileDevelopmentRight, teamId: TeamId, date: string): ProfileDevelopmentOffer | null {
  const p = s.players[right.id]!;
  const owns = teamId === right.from, improve = wouldStart(s, teamId, p);
  if (!owns && !improve) return null;
  const kind = improve && profileSigningRoom(s, teamId, right.year, teamId === s.user?.teamId) > 0 ? 'registered' : 'development';
  if (!owns && kind === 'development') return null;
  const annual = Math.ceil(right.ask * (kind === 'registered' ? FA.ai.most[1] : 1));
  const offer: ProfileDevelopmentOffer = { teamId, kind, annual, offeredOn: date };
  return developmentOfferProblem(s, right, offer) ? null : offer;
}

export function offerCpuDevelopmentRights(s: LeagueState, right: ProfileDevelopmentRight, date: string): void {
  if (right.outcome) return;
  for (const team of s.teams.filter((row) => s.rosters[row.id] && row.id !== s.user?.teamId).sort((a, b) => a.id.localeCompare(b.id))) {
    const offer = suggestedDevelopmentOffer(s, right, team.id, date);
    if (offer) right.offers[team.id] = offer;
  }
}

/** Open during the dated public-notice step. This never releases a player or assumes the user's proposal. */
export function openProfileDevelopmentRights(s: LeagueState, year: number, date: string): ProfileDevelopmentRight[] {
  const policy = developmentRenewalPolicy();
  if (!policy) return [];
  const book = s.profileDevelopmentRights ??= [];
  const opened: ProfileDevelopmentRight[] = [];
  for (const p of Object.values(s.players).filter((p) => p.teamId && p.status === 'active' && p.proSince <= year && p.contract?.kind === 'development').sort((a, b) => a.id.localeCompare(b.id))) {
    if (profileActivityBlocked(s, p.id) || book.some((row) => row.id === p.id && row.year === year)) continue;
    const tenure = tenureOf(s, p, year);
    const count = tenure.observedSeasons.filter((season) => season <= year).length;
    const reason = tenure.annualFreeContract ? 'annual' : count >= policy.automaticAfterSeasons ? 'three-seasons'
      : policy.formerRegisteredAnnualChoice && tenure.previousRegistered ? 'former-registered' : undefined;
    if (!reason) continue;
    const loyalty = FA.loyalty[0] + (FA.loyalty[1] - FA.loyalty[0]) * traitsOf(p).loyalty / 100;
    const right: ProfileDevelopmentRight = { id: p.id, year, from: p.teamId!, reason, openedOn: date, publicationOn: date,
      negotiableOn: addCalendarDays(date, leagueProfile().registration!.development.freeContractReentry?.waitDays ?? 1), automaticOn: `${year}-${policy.automaticReleaseOn}`,
      priorContract: structuredClone(p.contract!), ask: profileDevelopmentAsk(s, p.id), loyalty, unknownBefore: tenure.unknownBefore, offers: {} };
    if (!s.user) right.userReviewedOn = date;
    book.push(right); opened.push(right); offerCpuDevelopmentRights(s, right, date);
  }
  return opened;
}

export const pendingProfileDevelopmentRights = (s: LeagueState, year: number) => (s.profileDevelopmentRights ?? []).filter((right) => right.year === year && !right.outcome);
/** Normal salary renewal must not bypass an unresolved annual right. */
export const pendingProfileDevelopmentRight = (s: LeagueState, id: PlayerId, year: number) => pendingProfileDevelopmentRights(s, year).some((right) => right.id === id);

/** Resolve once at the legal termination date. All offers are rechecked against current ownership and budgets. */
export function settleProfileDevelopmentRight(s: LeagueState, right: ProfileDevelopmentRight, date: string): boolean {
  if (right.outcome) return true;
  if (date < right.automaticOn || date < right.negotiableOn) return false;
  const p = s.players[right.id];
  const laterAgreement = s.profileDevelopmentContracts?.some((row) => row.id === right.id && row.signedOn >= right.openedOn && row.season === right.year + 1);
  const superseded = !p ? 'missing-player' : p.status === 'retired' || p.status === 'overseas' ? 'retired' : p.teamId !== right.from ? 'ownership-change'
    : profileDomesticFaReserved(p) ? 'fa-declaration' : p.contract?.kind !== 'development' || laterAgreement ? 'new-contract' : undefined;
  if (superseded) { right.outcome = 'superseded'; right.supersededBy = superseded; right.decidedOn = date; return true; }
  if (!p || !right.userReviewedOn || profileActivityBlocked(s, p.id)) return false;
  const values = Object.values(right.offers).map((offer) => ({ offer, value: developmentOfferValue(right, offer), legal: !developmentOfferProblem(s, right, offer) }));
  right.values = values.map(({ offer, value, legal }) => ({ teamId: offer.teamId, value, legal }));
  const selected = values.filter((row) => row.legal && row.value >= right.ask).sort((a, b) => b.value - a.value || Number(b.offer.teamId === right.from) - Number(a.offer.teamId === right.from) || a.offer.teamId.localeCompare(b.offer.teamId))[0]?.offer;
  const keep = selected?.teamId === right.from && (selected.kind === 'registered' || right.reason === 'former-registered');
  if (!keep) {
    noteProfileFreeContract(s, p, right.from, right.publicationOn, 'development-period');
    removeFromRoster(s, p); p.teamId = null; p.status = 'freeAgent';
    if (!(s.pool ??= []).includes(p.id)) s.pool.push(p.id);
    if (right.reason !== 'former-registered') s.profileDevelopmentTenures![p.id]!.annualFreeContract = true;
  }
  right.guaranteedPay = { teamId: right.from, season: right.year, amount: right.priorContract.salaries.find((salary) => salary.season === right.year)?.amount ?? 0 };
  if (selected) {
    if (p.teamId !== selected.teamId) s.rosters[selected.teamId]![farmLevel().rosterKey].push(p.id);
    p.teamId = selected.teamId; p.status = 'active';
    p.contract = { teamId: selected.teamId, kind: selected.kind === 'registered' ? 'standard' : 'development', signedIn: right.year, signingBonus: 0,
      salaries: [...right.priorContract.salaries.filter((salary) => salary.season <= right.year), { season: right.year + 1, amount: selected.annual }] };
    s.pool = (s.pool ?? []).filter((id) => id !== p.id);
    right.selected = { ...selected };
    right.outcome = keep ? selected.kind === 'registered' ? 'registered' : 'retained' : 'signed';
  } else right.outcome = 'released';
  right.decidedOn = date;
  return true;
}

/** Stable ordering is transparent and consumes no RNG when simultaneous bids compete for a last roster spot. */
export function settleProfileDevelopmentRights(s: LeagueState, year: number, date: string): boolean {
  const value = (id: PlayerId) => s.players[id] ? keepValue(s.players[id]!, year + 1) : -Infinity;
  const pending = pendingProfileDevelopmentRights(s, year).sort((a, b) => value(b.id) - value(a.id) || a.id.localeCompare(b.id));
  for (const right of pending) if (!settleProfileDevelopmentRight(s, right, date)) return false;
  return true;
}
