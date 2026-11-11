import messages from '../i18n/profiles/posting-market.json';
import { getDisplayLocale as getLocale } from '../i18n';
import { hashUnit, rng } from '../draftroom';
import type { Player, PlayerId, TeamId, OverseasEntryContract } from '../model/types';
import { leagueProfile } from '../rules/profile';
import type { LeagueState } from './state';
import { addCalendarDays, postingWindow, profileCalendarDate } from './profile-calendar';
import { firstMinorTerm, postingEligibility, validPostingRegistration, type PostingEligibility, type InternationalPostingRegistration } from './posting-eligibility';
import { createOverseasClubs, overseasClubName, type OverseasClub } from './overseas-clubs';
import { createPostingPeriod, postingPoolRemaining, chargePostingPool, type InternationalPostingPeriod, type InternationalPostingReceipt } from './international-posting-pool';
import { storedFromUsd } from './contracts';
import { leaveLeague } from './offseason';
import { noteMove } from './moves';
import { joinProfileMlb } from './mlb';
import { POSTING, TRADES } from './tuning';
import { ageIn } from './players';

export interface ProfilePostingOffer { clubId: string; bonusUSD: number; tiebreak: number }
export interface ProfilePostingWindow {
  id: string; playerId: PlayerId; teamId: TeamId; winter: number; requestedOn: string; openedOn: string; deadline: string; expiresOn: string;
  /** Planned opening is not proof of filing. Actual filing is recorded only by that day's event. */
  scheduledOpeningOn?: string; openedActualOn?: string;
  status: 'scheduled' | 'open' | 'signed' | 'failed' | 'cancelled'; eligibility: PostingEligibility;
  block?: 'registration' | 'professional-evidence' | 'closed-period';
  offers?: ProfilePostingOffer[];
  resolvedOn?: string;
  result?: { kind: 'minor'; receipt: InternationalPostingReceipt } | { kind: 'major'; clubId: string; years: number; total: number; fee: number };
}
export interface ProfilePostingState {
  version: 1;
  clubs: OverseasClub[];
  periods: Record<number, InternationalPostingPeriod>;
  registrations: InternationalPostingRegistration[];
  windows: ProfilePostingWindow[];
}
export const postingMarketPolicy = () => leagueProfile().postingMarket;
export function postingMarketText(key: keyof typeof messages, values: Record<string, string | number> = {}, canonical = false): string {
  return Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), messages[key][canonical ? 'ko' : getLocale()]);
}
function requiredPolicy() {
  const policy = postingMarketPolicy();
  if (!policy) throw new Error('No profile posting market');
  return policy;
}
export function profilePostingState(s: LeagueState): ProfilePostingState {
  requiredPolicy();
  return s.profilePosting ??= { version: 1, clubs: createOverseasClubs(s.seed), periods: {}, registrations: [], windows: [] };
}
export function pendingProfilePosting(s: LeagueState, id: string): ProfilePostingWindow | undefined {
  return s.profilePosting?.windows.find((row) => row.playerId === id && (row.status === 'open' || row.status === 'scheduled'));
}
/** Record a real simulated administrative action; never backdate absent evidence. */
export function registerProfileInternational(s: LeagueState, row: InternationalPostingRegistration): void {
  const policy = requiredPolicy();
  addCalendarDays(row.registeredOn, 0);
  if (!s.players[row.playerId] || !Number.isInteger(row.period) || row.period < 1 || row.registeredOn > profileCalendarDate(s)) throw new Error('Invalid posting registration evidence');
  const deadline = `${row.period - 1}-${policy.international.registrationDeadline}`;
  if (row.registeredOn > deadline && !row.exception) throw new Error('Late international registration needs explicit approval evidence');
  if (row.exception && (!row.exception.reference.trim() || row.exception.approvedOn < row.registeredOn || row.exception.approvedOn > profileCalendarDate(s))) throw new Error('Invalid registration exception evidence');
  if (row.exception) addCalendarDays(row.exception.approvedOn, 0);
  const state = profilePostingState(s), old = state.registrations.find((record) => record.playerId === row.playerId && record.period === row.period);
  if (old) {
    if (JSON.stringify(old) !== JSON.stringify(row)) throw new Error('International registration evidence conflicts');
    return;
  }
  state.registrations.push(structuredClone(row));
}

export function openProfilePosting(s: LeagueState, id: PlayerId, next: number): ProfilePostingWindow {
  const policy = requiredPolicy(), date = profileCalendarDate(s), state = profilePostingState(s), winter = next - 1;
  const old = state.windows.find((window) => window.playerId === id && window.winter === winter);
  if (old) return old;
  if (date > `${winter}-${policy.application.closing}` || Number(date.slice(0, 4)) !== winter) throw new Error('Posting application is outside its legal window');
  const p = s.players[id];
  if (!p?.teamId || p.status !== 'active' || pendingProfilePosting(s, id)) throw new Error('Player cannot start this posting');
  const scheduled = date < `${winter}-${policy.application.opening}`, openedOn = scheduled ? `${winter}-${policy.application.opening}` : date;
  const window: ProfilePostingWindow = { id: `posting:${winter}:${id}`, playerId: id, teamId: p.teamId, winter, requestedOn: date, ...postingWindow(openedOn),
    status: scheduled ? 'scheduled' : 'open', ...(scheduled ? { scheduledOpeningOn: openedOn } : { openedActualOn: date }), eligibility: postingEligibility(p, date, policy) };
  state.windows.push(window);
  if (!scheduled) p.service.postedIn = winter;
  logProfilePosting(s, postingMarketText(scheduled ? 'scheduled' : 'opened', { name: p.name, opening: openedOn, deadline: window.deadline }, true), p.id, date);
  return window;
}

/** The next legal signature day in this unchanged 45-day window. A closed international
 * period does not pause the posting clock; an upcoming period needs its own prior registration. */
export function minorPostingSignatureDay(s: LeagueState, window: ProfilePostingWindow, earliest = profileCalendarDate(s)): string | undefined {
  const policy = requiredPolicy(), rows = s.profilePosting?.registrations.filter((row) => row.playerId === window.playerId) ?? [];
  addCalendarDays(earliest, 0);
  for (let date = earliest > window.openedOn ? earliest : window.openedOn; date <= window.deadline; date = addCalendarDays(date, 1)) {
    const monthDay = date.slice(5);
    if (monthDay >= policy.international.opening && monthDay <= policy.international.closing && rows.some((row) => validPostingRegistration(row, date, policy))) return date;
  }
  return undefined;
}
export function postingBonusBasis(grade: number): number {
  const band = [...requiredPolicy().bonus.bands].reverse().find((row) => grade >= row.from);
  return band?.dollars ?? 0;
}
export function profileMinorOffers(s: LeagueState, window: ProfilePostingWindow, signedOn: string): ProfilePostingOffer[] {
  const policy = requiredPolicy(), state = profilePostingState(s), p = s.players[window.playerId]!;
  const year = Number(signedOn.slice(0, 4)), period = state.periods[year] ??= createPostingPeriod(year, state.clubs, policy);
  const basis = postingBonusBasis(p.scouting.current), minimum = basis * policy.bonus.minimumShare;
  if (!basis) return [];
  const g = p.scouting.current, age = ageIn(p, window.winter + 1);
  const chance = Math.max(0.05, Math.min(0.95, POSTING.baseChance + (g - POSTING.minGrade) * POSTING.chancePerGrade - Math.max(0, age - 28) * POSTING.agePenalty));
  // One market-interest draw per player, preserving the original probability curve.
  if (rng(`${s.seed}|posting|${window.winter + 1}|${p.id}`)() > chance) return [];
  const [lo, hi] = policy.bonus.scale;
  return state.clubs.map((club) => {
    const raw = basis * (lo + hashUnit(`${s.seed}|posting-bonus|${window.id}|${year}|${club.id}`) * (hi - lo));
    const bonusUSD = Math.floor(Math.min(raw, postingPoolRemaining(period, club.id)) / policy.bonus.increment) * policy.bonus.increment;
    return { clubId: club.id, bonusUSD, tiebreak: hashUnit(`${s.seed}|posting-tie|${window.id}|${year}|${club.id}`) };
  }).filter((offer) => offer.bonusUSD >= minimum)
    .sort((a, b) => b.bonusUSD - a.bonusUSD || a.tiebreak - b.tiebreak || a.clubId.localeCompare(b.clubId));
}

function logProfilePosting(s: LeagueState, text: string, id: string, date: string): void {
  (s.transactions ??= []).push({ date, text, ids: [id] });
  if (s.transactions.length > TRADES.logSize) s.transactions.splice(0, s.transactions.length - TRADES.logSize);
}
function closeFailed(s: LeagueState, window: ProfilePostingWindow, date: string): void {
  window.status = 'failed'; window.resolvedOn = date;
  const p = s.players[window.playerId];
  const text = postingMarketText('failed', { name: p?.name ?? window.playerId }, true)
    + (window.block ? ` ${postingMarketText(window.block === 'registration' ? 'registration' : window.block === 'closed-period' ? 'closed' : 'evidence', {}, true)}` : '');
  logProfilePosting(s, text, window.playerId, date);
}
function completeProfileSigning(s: LeagueState, window: ProfilePostingWindow, club: OverseasClub, contract: OverseasEntryContract, fee: number, text: string): void {
  const p = s.players[window.playerId]!;
  // All validation and pool checks happen before this synchronous mutation group.
  const user = s.user;
  if (user?.teamId === window.teamId) {
    const amount = storedFromUsd(fee);
    user.fund += amount;
    user.ledger.push({ year: Number(contract.signedOn.slice(0, 4)), label: postingMarketText('fee', { name: p.name }, true), amount });
  }
  leaveLeague(s, p, 'overseas');
  // The legacy retirement cleanup forgets farm-only players. A posted prospect has a career to retain.
  s.players[p.id] = p;
  joinProfileMlb(p, window.winter, contract, overseasClubName(club, 'ko'));
  delete p.service.profileFaDeclaration;
  noteMove(s, p, 'posting', window.teamId, null, text, contract.signedOn);
  window.status = 'signed'; window.resolvedOn = contract.signedOn; delete window.block;
  logProfilePosting(s, text, p.id, contract.signedOn);
}
export type ProfileMajorQuote = (p: Player, next: number, r: () => number) => { years: number; total: number } | null;
/** Process daily, including idle offseason dates. No date is invented after a cursor has passed it. */
export function settleProfilePostings(s: LeagueState, date: string, majorQuote: ProfileMajorQuote, majorFee: (total: number) => number): void {
  if (!postingMarketPolicy() || !s.profilePosting) return;
  addCalendarDays(date, 0);
  const policy = requiredPolicy(), state = s.profilePosting;
  for (const window of state.windows) {
    if (!['scheduled', 'open'].includes(window.status) || date < window.openedOn) continue;
    const p = s.players[window.playerId];
    if (!p || p.teamId !== window.teamId || p.status !== 'active') { window.status = 'cancelled'; window.resolvedOn = date; continue; }
    if (window.status === 'scheduled') {
      if (date > `${window.winter}-${policy.application.closing}`) { closeFailed(s, window, date); continue; }
      // If a caller resumes late, file on the actual date; never backdate an unprocessed filing.
      Object.assign(window, postingWindow(date)); window.status = 'open'; window.openedActualOn = date;
      p.service.postedIn = window.winter;
      logProfilePosting(s, postingMarketText('opened', { name: p.name, deadline: window.deadline }, true), p.id, date);
    }
    if (date > window.deadline) { closeFailed(s, window, date); continue; }
    window.eligibility = postingEligibility(p, date, policy);
    if (window.eligibility.route === 'unknown') {
      window.block = 'professional-evidence';
      if (date === window.deadline) closeFailed(s, window, date);
      continue;
    }
    delete window.block;
    if (window.eligibility.route === 'minor') {
      const signatureDay = minorPostingSignatureDay(s, window, date);
      if (!signatureDay) {
        window.block = state.registrations.some((row) => row.playerId === p.id && validPostingRegistration(row, date, policy)) ? 'closed-period' : 'registration';
        if (date === window.deadline) closeFailed(s, window, date);
        continue;
      }
      if (date !== signatureDay) continue;
      window.offers = profileMinorOffers(s, window, date);
      const offer = window.offers[0];
      if (!offer) { if (date === window.deadline) closeFailed(s, window, date); continue; }
      const club = state.clubs.find((row) => row.id === offer.clubId)!, period = state.periods[Number(date.slice(0, 4))]!;
      const receipt: InternationalPostingReceipt = { id: window.id, playerId: p.id, clubId: club.id, signedOn: date, bonusUSD: offer.bonusUSD,
        chargedUSD: offer.bonusUSD <= policy.international.exemptBonusMaximum ? 0 : offer.bonusUSD, releaseFeeUSD: Math.round(offer.bonusUSD * policy.international.minorFeeRate) };
      const contract: OverseasEntryContract = { kind: 'minor', approved: true, signedOn: date, clubId: club.id, clubNames: { ...club.names }, careerModel: 'original-annual-summary',
        bonusUSD: receipt.bonusUSD, releaseFeeUSD: receipt.releaseFeeUSD, initialTermSeasons: firstMinorTerm(p, date, policy), salaryStatus: 'not-simulated', serviceStatus: 'not-simulated' };
      // Recheck the exact period, registration and balance immediately before accepting.
      if (!state.registrations.some((row) => row.playerId === p.id && validPostingRegistration(row, date, policy))) throw new Error('Posting registration disappeared before signing');
      chargePostingPool(period, receipt, policy);
      window.result = { kind: 'minor', receipt };
      completeProfileSigning(s, window, club, contract, receipt.releaseFeeUSD, postingMarketText('minor', { name: p.name, club: overseasClubName(club, 'ko'), bonus: receipt.bonusUSD, fee: receipt.releaseFeeUSD }, true));
    } else {
      if (date !== window.deadline) continue;
      const quote = majorQuote(p, window.winter + 1, rng(`${s.seed}|posting|${window.winter + 1}|${p.id}`));
      if (!quote) { closeFailed(s, window, date); continue; }
      const club = state.clubs[Math.floor(hashUnit(`${s.seed}|posting-club|${window.id}`) * state.clubs.length)]!, fee = majorFee(quote.total);
      const contract: OverseasEntryContract = { kind: 'major', approved: true, signedOn: date, clubId: club.id, clubNames: { ...club.names }, careerModel: 'original-annual-summary', guaranteedYears: quote.years, guaranteedUSD: quote.total };
      window.result = { kind: 'major', clubId: club.id, ...quote, fee };
      completeProfileSigning(s, window, club, contract, fee, postingMarketText('major', { name: p.name, club: overseasClubName(club, 'ko'), years: quote.years, total: quote.total, fee }, true));
    }
  }
}
