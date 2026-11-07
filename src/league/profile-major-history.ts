import type { Player, TeamId } from '../model/types';
import { profileOf } from '../rules/profile';
import { developmentClass, chooseSquad } from '../leagues/us/player-supply';
import { currentValue, futureValue, isPitcher, keepValue } from './players';
import { orgPlayers, type LeagueState } from './state';
import { addMajorReserve, initializeMajorReserve, majorReserveRoleTargets, selectMajorActive } from './profile-major-roster';
import { createProfileMajorPromotion, createProfileMinorSigning, initializeProfileServiceEstimate, recordProfileContract } from './profile-service-contracts';
import type { ProfileMinorLevel } from './profile-major-payroll';
import { addCalendarDays, profileCalendarDate } from './profile-calendar';

/** H1/R1 management preference from the accepted 175-player source model: about half pitchers and
 * twelve catchers. These are supply preferences, not additional legal roster limits or six playing teams. */
export function selectProfileHistoryAdditions(owned: readonly Player[], pool: readonly Player[], target = 175): Player[] {
  if (!Number.isSafeInteger(target) || target < 54 || owned.length > target || new Set([...owned, ...pool].map(p => p.id)).size !== owned.length + pool.length) throw new Error('Invalid H1 supply pool');
  const count = target - owned.length;
  if (!count) return [];
  const pitchers = owned.filter(isPitcher).length, hitters = owned.length - pitchers;
  const pitcherTarget = Math.max(pitchers, Math.min(Math.floor(target / 2), target - hitters));
  const hitterNeed = count - (pitcherTarget - pitchers);
  const catcherNeed = Math.min(Math.max(0, 12 - owned.filter(p => !isPitcher(p) && p.position === 'C').length), hitterNeed);
  const sorted = [...pool].sort((a, b) => futureValue(b) - futureValue(a) || a.id.localeCompare(b.id, 'en'));
  const selected: Player[] = [];
  const take = (test: (p: Player) => boolean, wanted: number) => {
    const found = sorted.filter(p => !selected.includes(p) && test(p)).slice(0, wanted);
    if (wanted < 0 || found.length !== wanted) throw new Error('Source generator cannot fill H1 vacancies');
    selected.push(...found);
  };
  take(isPitcher, pitcherTarget - pitchers);
  take(p => !isPitcher(p) && p.position === 'C', catcherNeed);
  take(p => !isPitcher(p), count - selected.length);
  return selected;
}

/** Exact vacancies only. Source abilities, positions and growth are retained, while the profile supplies
 * N1/R95/Q1 identities. Fast history uses S15, and recorded history uses the actual winter signing date. */
export function fillProfileHistoryVacancies(s: LeagueState, year: number, signedOn?: string, source: 'history' | 'expansion' = 'history'): Player[] {
  const profile = profileOf(s.league ?? 'kbo'), policy = profile.majorRoster;
  if (!policy || !profile.serviceArbitration) return [];
  const closedThrough = s.profileCash?.through;
  if (signedOn && (!closedThrough || signedOn !== profileCalendarDate(s) ||
      signedOn !== addCalendarDays(closedThrough, 1) || Number(signedOn.slice(0, 4)) !== year)) {
    throw new Error('Recorded H1 entrants must sign on the open winter calendar day');
  }
  const added: Player[] = [];
  for (const team of s.teams) {
    const owned = orgPlayers(s, team.id).filter(p => p.status === 'active');
    if (owned.length === policy.organizationLimit) continue;
    if (owned.length > policy.organizationLimit) throw new Error('H1 cannot discard existing contracts to make room');
    const key = source === 'history' ? `${s.seed}|profile-history-recruit|${team.id}` : `${s.seed}|profile-expansion-recruit|${team.id}`;
    const raw = developmentClass(key, year, 0).map(p => ({ ...p, id: source === 'history' ? `${team.id}:${p.id}` : `expansion:${team.id}:${p.id}` }));
    const localized = profile.names.draftClass(raw, key, signedOn);
    const selected = selectProfileHistoryAdditions(owned, localized, policy.organizationLimit);
    const prepared = selected.map(p => {
      const date = signedOn ?? p.origin.entryEligibility?.assessedOn;
      if (!date || Number(date.slice(0, 4)) !== year) throw new Error('H1 entrant has no first-signing date');
      const plan = createProfileMinorSigning(s, p, team.id, date, 0);
      plan.minorPayroll.firstSignedBasis = source === 'expansion' ? 'recorded' : signedOn ? 'R1-history' : 'historical-S15';
      plan.contract.major!.basis = 'R1';
      return { p, plan };
    });
    for (const { p, plan } of prepared) {
      p.status = 'active'; p.teamId = team.id; p.proSince = year;
      p.contract = plan.contract; p.profileMinorPayroll = plan.minorPayroll;
      p.service.military = 'exempt';
      if (!signedOn) initializeProfileServiceEstimate(s, p, year);
      s.players[p.id] = p; s.rosters[team.id]!.third.push(p.id); added.push(p);
    }
  }
  return added;
}

export function finishRecordedProfileHistoryWinter(s: LeagueState, next: number): void {
  const date = profileCalendarDate(s);
  fillProfileHistoryVacancies(s, next, date);
  prepareProfileHistoryRosters(s, next, date, true);
}

/** Preserve existing reserve rights. Empty places use original keep/current scouting, reserving enough
 * hitters for the approved September cap; no option years or invented demotion procedures are added. */
export function prepareProfileHistoryRosters(s: LeagueState, year: number, date: string, recorded = false): void {
  const profile = profileOf(s.league ?? 'kbo'), policy = profile.majorRoster;
  if (!policy || !profile.serviceArbitration) return;
  for (const team of s.teams) {
    const owned = orgPlayers(s, team.id).filter(p => p.status === 'active');
    if (owned.length !== policy.organizationLimit) throw new Error('H1 roster preparation requires the owned organization');
    if (s.majorRoster?.reserve[team.id]?.length === 0) delete s.majorRoster.reserve[team.id];
    const reserve = initializeMajorReserve(s, team.id, date)!;
    const missing = policy.reserveLimit - reserve.length;
    if (missing > 0) {
      const candidates = owned.filter(p => !reserve.includes(p.id)).sort((a, b) => keepValue(b, year) - keepValue(a, year) || a.id.localeCompare(b.id, 'en'));
      const targetHitters = recorded ? majorReserveRoleTargets(policy).hitters : policy.september.active - policy.september.pitchers;
      const hitterNeed = Math.max(0, targetHitters - reserve.filter(id => !isPitcher(s.players[id]!)).length);
      const additions = candidates.filter(p => !isPitcher(p)).slice(0, Math.min(hitterNeed, missing));
      if (recorded) {
        for (const p of candidates) if (additions.length < missing && isPitcher(p)) additions.push(p);
      }
      for (const p of candidates) if (additions.length < missing && !additions.includes(p)) additions.push(p);
      addMajorReserve(s, team.id, additions.map(p => p.id));
    }
    const active = selectMajorActive(s, team.id, date)!;
    const remaining = owned.filter(p => !active.includes(p.id));
    const aaa = chooseSquad(remaining, policy.aaa.active);
    const below = remaining.filter(p => !aaa.includes(p.id)).sort((a, b) => currentValue(b) - currentValue(a) || a.id.localeCompare(b.id, 'en'));
    const levels = new Map<string, ProfileMinorLevel>([...active, ...aaa].map(id => [id, 'AAA']));
    let cursor = 0;
    for (const [index, group] of policy.lower.payrollGroups.entries()) {
      if (!['AA', 'High-A', 'A', 'Rookie'].includes(group.level)) throw new Error('Unknown non-playing payroll classification');
      const end = index === policy.lower.payrollGroups.length - 1 ? below.length : Math.min(below.length, cursor + group.target);
      for (const p of below.slice(cursor, end)) levels.set(p.id, group.level as ProfileMinorLevel);
      cursor = end;
    }
    for (const p of owned) {
      const level = levels.get(p.id);
      if (!level || !p.profileMinorPayroll) throw new Error('H1 paid-level allocation is incomplete');
      p.profileMinorPayroll = { ...p.profileMinorPayroll, level };
    }
    s.rosters[team.id]!.active = active;
    s.rosters[team.id]!.futures = aaa;
    s.rosters[team.id]!.third = below.map(p => p.id);
    for (const id of s.majorRoster!.reserve[team.id]!) {
      const p = s.players[id]!;
      if (p.contract?.major?.kind === 'major') continue;
      const plan = createProfileMajorPromotion(s, p, year, date);
      recordProfileContract(s, p, plan.contract, year, date, plan.quote, { guarantee: plan.contract.major!.majorSalaryGuaranteed, basis: 'C1-T1-C2', term: plan.contract.major!.term! });
      p.contract = plan.contract;
    }
  }
}

/** A2's approved top20/next10 estimate, with zero first-contract-year activity. No games or actual days. */
export function creditProfileVirtualService(s: LeagueState, year: number, teamId: TeamId, ranked: readonly Player[]): void {
  const policy = profileOf(s.league ?? 'kbo').serviceArbitration;
  if (!policy) return;
  ranked.forEach((p, index) => {
    if (p.teamId !== teamId || !p.profileMinorPayroll) throw new Error('Virtual service requires an owned signed player');
    const ledger = p.service.majorContractService;
    if (!ledger) throw new Error('Virtual service requires its estimate ledger');
    const rows = ledger.estimatedSeasons ??= [];
    if (rows.some(row => row.year === year)) return;
    const firstYear = Number(p.profileMinorPayroll.firstSignedOn.slice(0, 4));
    const days = year <= firstYear ? 0 : index < 20 ? policy.serviceDaysPerYear : index < 30 ? 70 : 0;
    rows.push({ year, days, basis: 'bootstrap-estimate' });
    p.service.carriedDays += days;
    while (p.service.carriedDays >= policy.serviceDaysPerYear) { p.service.carriedDays -= policy.serviceDaysPerYear; p.service.creditedSeasons++; }
  });
}
