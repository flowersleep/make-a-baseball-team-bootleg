import { freeAgentsFor, removeFromRoster } from './offseason';
import { orgPlayers, type LeagueState } from './state';
import type { Player, TeamId } from '../model/types';
import { addMajorReserve, majorRosterPolicy } from './profile-major-roster';
import { keepValue, isPitcher } from './players';
import { profileCalendarDate } from './profile-calendar';
import { syncProfileCashMirror } from './profile-cash-state';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { createProfileMajorPayCalendar, projectProfileMajorPayroll } from './profile-major-payroll';
import { profilePayrollBudget } from './profile-organization';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { noteMove } from './moves';
import { renewSalary } from './contracts';
import { profileRule5ActiveIds } from './profile-mlb-rule5-roster';
import { mlbYearDates } from '../rules/profiles/mlb-calendar';
import { usRule5Eligibility, US_RULE5_PRICES, validateUSRule5Protection } from '../leagues/us/rule5-rules';
import { availableUSRule5Candidates, beginUSRule5Selection, createUSRule5Session, nextUSRule5Club, passUSRule5, recordUSRule5Pick, type USRule5Candidate, type USRule5Session } from '../leagues/us/rule5-session';

function rule5Order(s: LeagueState, year: number): TeamId[] {
  const expansion = [s.user?.teamId, s.twelve?.teamId].filter((id): id is string => !!id);
  const records = s.history.find(summary => summary.year === year)?.table ?? [];
  const eligible = s.teams.filter(team => !expansion.includes(team.id) || (team.firstTeamFrom ?? Infinity) <= year + 1);
  return eligible.sort((a, b) => {
    const left = records.find(row => row.teamId === a.id), right = records.find(row => row.teamId === b.id);
    if (!left || !right) return left ? 1 : right ? -1 : expansion.indexOf(a.id) - expansion.indexOf(b.id);
    return left.pct - right.pct || a.id.localeCompare(b.id);
  }).map(team => team.id);
}

function eligibility(s: LeagueState, p: Player, date: string, teamId: TeamId): USRule5Candidate {
  const signed = p.profileMinorPayroll!.firstSignedOn, year = Number(signed.slice(0, 4));
  const regular = createProfileMajorPayCalendar(year).majorClosing;
  const post = (s.history.find(summary => summary.year === year)?.series ?? [])
    .filter(series => series.high === teamId || series.low === teamId).flatMap(series => series.games.map(game => game.date));
  const end = [regular, ...post].sort().at(-1)!;
  const result = usRule5Eligibility({
    birthday: p.birthday, firstSignedOn: signed, meeting: date, firstSeasonEndedOn: end,
    previouslyEligible: Object.values(s.profileMlbRule5 ?? {}).some(session => session.date < date && session.candidates[p.id]?.eligible === true),
    outrighted: false, sameClubResignedWithinYear: false, voluntarilyExposed: false,
  });
  return { id: p.id, clubId: teamId, eligible: result.eligible, reason: result.reason };
}

function openRule5(s: LeagueState, year: number, date: string): USRule5Session {
  const order = rule5Order(s, year);
  const protections: USRule5Session['protections'] = {}, candidates: USRule5Candidate[] = [];
  const free = new Set(freeAgentsFor(s, year + 1).map(p => p.id));
  for (const club of order) {
    const major = [...(s.majorRoster?.reserve[club] ?? [])];
    const players = orgPlayers(s, club).filter(p => p.status === 'active' && !!p.profileMinorPayroll && !!p.contract);
    const minor = players.filter(p => !major.includes(p.id) && !free.has(p.id))
      .sort((a, b) => keepValue(b, year + 1) - keepValue(a, year + 1) || a.id.localeCompare(b.id)).slice(0, 38).map(p => p.id);
    protections[club] = { major, minor };
    for (const p of players) candidates.push(free.has(p.id) ?
      { id: p.id, clubId: club, eligible: false, reason: 'free-agent' } : eligibility(s, p, date, club));
  }
  return createUSRule5Session(year, order, protections, candidates);
}

export function prepareProfileRule5(s: LeagueState, year: number): void {
  if (!s.profileCash || s.profileHistory) return;
  const years = s.profileMlbRule5 ??= {};
  const session = years[year] ??= openRule5(s, year, mlbYearDates(year).rule5On);
  const user = s.user?.teamId;
  if (!session.filed.length) session.filed = session.order.filter(id => id !== user);
  if (!user || !session.order.includes(user) || session.filed.includes(user)) return;
  const candidates = orgPlayers(s, user).filter(p => !session.protections[user]!.major.includes(p.id) && !!session.candidates[p.id] && session.candidates[p.id]!.reason !== 'free-agent')
    .sort((a, b) => keepValue(b, year + 1) - keepValue(a, year + 1) || a.id.localeCompare(b.id)).map(p => p.id);
  if (candidates.length) s.pending = { kind: 'secondProtect', rule5: true, protect: 38, candidates };
  else session.filed.push(user);
}

export function fileProfileRule5(s: LeagueState, year: number, teamId: TeamId, ids: string[]): void {
  const session = s.profileMlbRule5?.[year];
  if (!session || session.stage !== 'protection' || session.filed.includes(teamId) || !session.protections[teamId]) {
    throw new Error('The Rule 5 protection list is not open');
  }
  const lists = { major: session.protections[teamId]!.major, minor: [...ids] };
  validateUSRule5Protection(lists, Object.values(session.candidates).filter(p => p.clubId === teamId).map(p => p.id));
  session.protections[teamId] = lists;
  session.filed.push(teamId);
}

function signingPool(s: LeagueState, session: USRule5Session, club: TeamId): Player[] {
  const major = session.stage === 'major', policy = majorRosterPolicy(s)!;
  const phase = major ? 'major' : 'minor';
  const next = session.year + 1;
  const minimum = major ? 780 : 0;
  // Each selection must fit beside every already-retained Rule 5 player next
  // season. Winter selections are not in roster.active yet, so counting only
  // that list could buy fourteen mandatory pitchers for thirteen legal places.
  const held = major ? profileRule5ActiveIds(s, club, `${next}-01-01`) : [];
  const heldPitchers = held.filter(id => isPitcher(s.players[id]!)).length;
  if (major && held.length >= policy.regular.active) return [];
  if (session.protections[club]![phase].length >= (major ? policy.reserveLimit : 38) ||
      orgPlayers(s, club).length >= policy.organizationLimit ||
      (profileMlbCpuAcquisitionCash(s, club, session.date, next, minimum) ?? 0) < US_RULE5_PRICES[phase] / 1_000) return [];
  if (major && (projectProfileMajorPayroll(s, club, next, { quoteAnnual: p => renewSalary(p, next, s) })?.major ?? Infinity) + minimum >
      profilePayrollBudget(s, club)) return [];
  return availableUSRule5Candidates(session, club).map(row => s.players[row.id]!)
    .filter(p => !major || !p || !isPitcher(p) || heldPitchers < policy.regular.pitchers)
    .filter(p => p && !(s.profileMlbRule5Holds?.[p.id]?.salaryShare && s.profileMlbRule5Holds[p.id]!.salaryShare!.through >= session.date))
    .filter(p => p?.contract?.major?.kind === 'minor' && p.status === 'active' && p.teamId === session.candidates[p.id]?.clubId)
    .sort((a, b) => keepValue(b, next) - keepValue(a, next) || a.id.localeCompare(b.id));
}

export function pickProfileRule5(s: LeagueState, session: USRule5Session, club: TeamId, id: string | null): void {
  if (id === null) { passUSRule5(session, club); return; }
  const p = signingPool(s, session, club).find(player => player.id === id);
  if (!p || !p.teamId || !p.contract || !s.profileCash) throw new Error('The Rule 5 selection is unavailable');
  const from = p.teamId, major = session.stage === 'major';
  const prepared = structuredClone(session), pick = recordUSRule5Pick(prepared, club, id);
  const payment = `rule5:${session.year}:${id}`;
  applyProfileRuntimePayment(s.profileCash, {
    id: payment, kind: 'payment', basis: 'actual', date: session.date, accountingYear: session.year,
    category: 'rule5-fee', evidenceRef: payment, fromClubId: club, toClubId: from,
    amountCents: pick.feeUSD * 100, admission: 'elective',
  });
  noteMove(s, p, 'secondDraft', from, club, undefined, session.date);
  removeFromRoster(s, p);
  p.teamId = club;
  p.contract.teamId = club;
  s.rosters[club]!.futures.push(id);
  if (major) {
    addMajorReserve(s, club, [id]);
    (s.profileMlbRule5Holds ??= {})[id] = { from, to: club, selectedOn: session.date, originalWeekly: p.contract.major!.minorWeekly };
  }
  Object.assign(session, prepared);
  syncProfileCashMirror(s);
}

export function runProfileRule5(s: LeagueState, year: number): 'waiting' | 'done' {
  if (!s.profileCash || s.profileHistory) return 'done';
  const years = s.profileMlbRule5 ??= {};
  const session = years[year];
  if (!session || session.date !== profileCalendarDate(s)) throw new Error('Rule 5 requires the dated protection filing');
  if (session.stage === 'protection') {
    const current = openRule5(s, year, session.date);
    for (const club of session.order) {
      const snapshot = session.protections[club]!, latest = current.protections[club]!;
      snapshot.major = latest.major;
      snapshot.minor = snapshot.minor.filter(id => current.candidates[id]?.clubId === club && !latest.major.includes(id));
    }
    session.candidates = current.candidates;
    beginUSRule5Selection(session);
  }
  for (let club = nextUSRule5Club(session); club; club = nextUSRule5Club(session)) {
    const candidates = signingPool(s, session, club);
    if (club === s.user?.teamId && candidates.length) {
      const phase = session.stage === 'major' ? 'major' : 'minor';
      s.pending = { kind: 'secondPick', rule5: phase, round: session.round,
        fee: US_RULE5_PRICES[phase] / 1_000, candidates: candidates.map(p => p.id) };
      return 'waiting';
    }
    const active = s.rosters[club]!.active;
    const chosen = candidates.find(p => session.stage === 'minor' ?
      keepValue(p, year + 1) > Math.min(Infinity, ...s.rosters[club]!.futures.map(id => keepValue(s.players[id]!, year + 1))) :
      keepValue(p, year + 1) >= 3 + Math.min(Infinity, ...active.filter(id => isPitcher(s.players[id]!) === isPitcher(p)).map(id => keepValue(s.players[id]!, year + 1))));
    pickProfileRule5(s, session, club, chosen?.id ?? null);
  }
  return 'done';
}
