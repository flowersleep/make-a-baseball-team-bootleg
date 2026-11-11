import { farmLevel } from './farm';
import { majorRosterPolicy, majorReserveIds, majorActiveProblem, majorRosterProblemText, filterMajorActive, majorRegistrationAvailable } from './profile-major-roster';
import { k as __i18n_k } from '../i18n/index';
/* The postseason entry (1.9.0, from the 1.9 plan): before each series a club hands in thirty players (KBO since 2017:
   30 registered, 28 in uniform each game; the game lets all thirty play, as the regular season lets the whole first
   team play). Only players registered with the club by July 31 may be in it, foreign players by August 15 (S83): the
   league notes who they were on those days. The entry becomes the club's first team for the series; when the
   postseason is over each club gets its regular-season first team back. The user's club chooses its own before each
   series (a decision, unless the stop for it is off), the others the manager's way.

   2.0.47 (user report: 부상·문책성 2군으로 빠져 있던 선수는 포스트시즌 경기가 복귀 뒤에 열려도 엔트리에 못 넣는다): a player
   who is out now but back by the series' first game (an injury healed, a 문책성 2군행 or a suspension served by then)
   may be in the entry; he plays once he is back. During the postseason the days pass for them too (upkeep below): an
   injury heals, a stay in the futures and a suspension end on their dates. */
import type { PlayerId, TeamId } from '../model/types';
import { rules } from '../rules/profile';
import { chooseActive } from './manager';
import { currentValue, isForeign, isPitcher } from './players';
import { orgPlayers, registeredIds, type Decision, type LeagueState, type SeriesResult } from './state';
import { createProfileMajorPromotion, recordProfileContract } from './profile-service-contracts';
import { filterProfileRoster, noteProfileDemotions, profileRegistration, profileRosterProblem, registrationDate, registrationProblemText } from './profile-registration';

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
import { stopsOf } from './stops';

/** The postseason entry of the league in force (read when used: the league may change). */
export const entryRules = (round?: SeriesResult['round']) => {
  const rule = rules().league.postseasonEntry, policy = profileRegistration();
  return policy ? { ...rule, registered: round === 'ks' ? policy.postseason.championshipRegistered : policy.postseason.leagueSeriesRegistered } : rule;
};
const roundOf = (s: LeagueState, teamId: TeamId, round?: SeriesResult['round']) => round ?? (s.pending?.kind === 'postEntry' && s.user?.teamId === teamId ? s.pending.round : undefined) ?? s.bracket?.live.find((x) => [x.high, x.low].includes(teamId))?.round ?? s.postEntry?.round?.[teamId];
/** Pitchers in an entry the manager's way (KBO postseason entries carry 13–15). */
const ENTRY_PITCHERS = 14;
/** The fewest a user's entry may have, and the hitters and pitchers a game needs. */
export const ENTRY_MIN = { players: 26, hitters: 10, pitchers: 9 };
/** The Korean gameplay mix is not an MLB roster rule. The MLB engine already requires
 * one usable pitcher and nine batters; the profile supplies total size and pitcher ceiling. */
export function entryMinimums(s: LeagueState) {
  const policy = majorRosterPolicy(s);
  return policy ? { players: policy.postseason.active, hitters: 9, pitchers: 1 } : ENTRY_MIN;
}


export interface PostEntryState {
  year: number;
  /** Registered players (foreign players apart) on July 31, and foreign players on August 15, by club. */
  domestic?: Record<TeamId, PlayerId[]>;
  foreign?: Record<TeamId, PlayerId[]>;
  /** Each club's regular-season first team, given back after the postseason. */
  before?: Record<TeamId, PlayerId[]>;
  /** The round each club's entry is for. */
  round?: Record<TeamId, SeriesResult['round']>;
  injuryReplacements?: Record<TeamId, { round: SeriesResult['round']; playerId: PlayerId; injuredId: PlayerId; approvedOn: string }[]>;
}

const stateOf = (s: LeagueState): PostEntryState => (s.postEntry?.year === s.year ? s.postEntry : (s.postEntry = { year: s.year }));

/** At the end of a regular-season day: the registered players once the deadline has passed. */
export function noteEligibility(s: LeagueState) {
  if (s.phase !== 'regular') return;
  const next = s.schedule[s.next]?.date ?? `${s.year}-12-31`;
  const late = next > `${s.year}-${entryRules().deadline}`,
    lateForeign = next > `${s.year}-${entryRules().foreignDeadline}`;
  if (!late) return;
  const e = stateOf(s);
  const clubs = s.teams.filter((t) => s.rosters[t.id]).map((t) => t.id);
  const snap = (foreign: boolean) => Object.fromEntries(clubs.map((id) => [id, (majorReserveIds(s, id) ?? registeredIds(s, id)).filter((p) => isForeign(s.players[p]!) === foreign)]));
  e.domestic ??= snap(false);
  if (lateForeign) e.foreign ??= snap(true);
}

/** The day he is back from what keeps him out (an injury, a 문책성 2군행, the national team, a suspension served by
    date), or null when nothing does; Infinity when it is not by a date (a suspension in games, training abroad). */
export function backOn(s: LeagueState, id: PlayerId): string | null | typeof Infinity {
  if (s.abroad?.[id]) return Infinity;
  const sus = s.suspended?.[id];
  if (sus && (sus.games || !sus.until)) return Infinity;
  const i = s.injuries[id];
  const dates = [i && !i.dtd ? i.until : '', s.discipline?.[id]?.until ?? '', sus?.until ?? '', s.away?.[id] ? addDays(s.away[id]!, 1) : ''].filter(Boolean);
  return dates.length ? dates.sort().at(-1)! : null;
}

/** Why a registered player cannot be in the club's entry, or null. A league without the lists (a save from before
    1.9.0, or a season that never reached the deadline) lets everyone in. 2.0.47: `by`, the series' first game — one
    back by then may be in it. */
export function entryProblem(s: LeagueState, teamId: TeamId, id: PlayerId, by?: string, round?: SeriesResult['round']): 'late' | 'out' | null {
  const p = s.players[id]!;
  const e = s.postEntry?.year === s.year ? s.postEntry : undefined;
  const list = (isForeign(p) ? e?.foreign : e?.domestic)?.[teamId];
  const replacement = majorRosterPolicy(s) && e?.injuryReplacements?.[teamId]?.some(row =>
    row.playerId === id && (!by || row.approvedOn <= by));
  if (list && !list.includes(id) && !replacement) return 'late';
  if (p.status !== 'active') return 'out';
  const back = backOn(s, id);
  if (back !== null && (!by || back > by)) return 'out';
  const profile = profileRegistration();
  if (profile && roundOf(s, teamId, round) !== 'ks' && s.demoted?.[id] && (by ?? registrationDate(s)) < addDays(s.demoted[id]!, profile.deregistrationDays)) return 'out';
  return null;
}

/** The players a club may put in its entry. */
export const entryCandidates = (s: LeagueState, teamId: TeamId, by?: string, round?: SeriesResult['round']) => (majorReserveIds(s, teamId) ?? registeredIds(s, teamId)).filter((id) => !entryProblem(s, teamId, id, by, round));

/** The manager's entry: the first team's shape, thirty strong, from the eligible players. */
export const chooseEntry = (s: LeagueState, teamId: TeamId, by?: string, round?: SeriesResult['round']) =>
  chooseActive(s, teamId, { size: entryRules(roundOf(s, teamId, round)).registered, pitchers: majorRosterPolicy(s)?.postseason.pitchers ?? ENTRY_PITCHERS, from: entryCandidates(s, teamId, by, round), vetted: true,
    ...(profileRegistration() || majorRosterPolicy(s) ? { date: by, scope: roundOf(s, teamId, round) === 'ks' ? 'candidates' as const : 'registered' as const } : {}) });

function incompleteEntry(s: LeagueState, ids: PlayerId[]) {
  const pitchers = ids.filter(id => isPitcher(s.players[id]!)).length;
  return ids.length < entryMinimums(s).players || pitchers < entryMinimums(s).pitchers || ids.length - pitchers < entryMinimums(s).hitters;
}

/** Apply the 2026 pre-series injury petition where eligible players cannot fill a playable entry.
 * The August 31 payroll observation establishes club ownership independently of later contracts. */
function fillMlbInjuryEntries(s: LeagueState, club: TeamId, round: SeriesResult['round'], date: string) {
  const policy = majorRosterPolicy(s), cash = s.profileCash;
  if (!policy || !cash?.through || !s.user) return;
  const eligible = stateOf(s), deadline = `${s.year}-08-31`, reserve = s.majorRoster!.reserve[club]!;
  const payroll = cash.payroll[s.year]?.players;
  if (!payroll) return;
  const listed = new Set([...(eligible.domestic?.[club] ?? []), ...(eligible.foreign?.[club] ?? [])]);
  const prior = (eligible.injuryReplacements ??= {})[club] ??= [];
  const used = new Set(prior.map(row => row.injuredId));
  const approvedOn = addDays(cash.through, 1);
  const injuries = [...listed].filter(id => {
    const p = s.players[id], row = s.injuries[id];
    if (!p || p.teamId !== club || !row?.onList || row.dtd || row.until <= date || used.has(id)) return false;
    // MLR 41(a)(2)(i) expressly allows replacement of a short injured-list
    // player before a series starts even before that list's minimum expires.
    // This game records the ordinary short list, not a separate 60-day list.
    return true;
  });
  const available = orgPlayers(s, club).filter(p =>
    p.status === 'active' && !!p.contract && !listed.has(p.id) && !prior.some(row => row.playerId === p.id) &&
    majorRegistrationAvailable(s, club, p.id, date) && (backOn(s, p.id) ?? '') <= date && payroll[p.id]?.segments.some(segment =>
      segment.from <= deadline && segment.through >= deadline && segment.assignment.teamId === club))
    .sort((a, b) => currentValue(b) - currentValue(a) || a.id.localeCompare(b.id));
  for (let entry = chooseEntry(s, club, date, round); incompleteEntry(s, entry); entry = chooseEntry(s, club, date, round)) {
    const pitchers = entry.filter(id => isPitcher(s.players[id]!)).length;
    const needPitcher = pitchers < entryMinimums(s).pitchers ||
      entry.length - pitchers >= policy.postseason.active - policy.postseason.pitchers && pitchers < policy.postseason.pitchers;
    // This is the petition before a series starts. The same-role restriction
    // applies to replacements during a series, not this eligibility petition.
    const injury = injuries[0];
    const candidate = available.find(p => isPitcher(p) === needPitcher && (reserve.includes(p.id) || reserve.length < policy.reserveLimit));
    if (!injury || !candidate) break;
    if (!reserve.includes(candidate.id)) {
      if (candidate.contract!.major?.kind === 'minor') {
        const promotion = createProfileMajorPromotion(s, candidate, s.year, approvedOn);
        recordProfileContract(s, candidate, promotion.contract, s.year, approvedOn, promotion.quote, {
          guarantee: promotion.contract.major!.majorSalaryGuaranteed, basis: 'C1-T1-C2', term: promotion.contract.major!.term!,
        });
        candidate.contract = promotion.contract;
      } else if (candidate.contract!.major?.kind !== 'major') break;
      // An outrighted major contract already supplies its salary and guarantee.
      // Re-register it without replacing the contract or blocking lower candidates.
      reserve.push(candidate.id);
    }
    prior.push({ round, playerId: candidate.id, injuredId: injury, approvedOn });
    injuries.splice(injuries.indexOf(injury), 1);
    available.splice(available.indexOf(candidate), 1);
  }
}

/** What the scouts suggest for the user's club: the general manager's first team as it stands (the eligible ones),
    filled up to thirty the manager's way. 2.0.47: one out now but back by the first game goes in when the manager
    would take him (off the first team while he was hurt or sent down), in place of the first team's least wanted. */
export function suggestedEntry(s: LeagueState, teamId: TeamId, by?: string, round?: SeriesResult['round']): PlayerId[] {
  const resolvedRound = roundOf(s, teamId, round), size = entryRules(resolvedRound).registered;
  const ok = new Set(entryCandidates(s, teamId, by, resolvedRound));
  const keep = (stateOf(s).before?.[teamId] ?? s.rosters[teamId]!.active).filter((id) => ok.has(id));
  const pick = chooseEntry(s, teamId, by, resolvedRound);
  const want = new Set(pick);
  let out = [...new Set([...keep, ...pick.filter((id) => backOn(s, id) !== null)])];
  while (out.length > size) {
    const drop = [...out].reverse().find((id) => !want.has(id)) ?? out.at(-1)!;
    out = out.filter((id) => id !== drop);
  }
  for (const id of pick) if (out.length < size && !out.includes(id)) out.push(id);
  if (majorRosterPolicy(s)) {
    const suggested = filterMajorActive(s, teamId, [...out, ...pick], by ?? registrationDate(s));
    // Preserving the regular roster must not crowd the required pitchers/bats
    // out of an otherwise playable manager recommendation.
    return incompleteEntry(s, suggested) && !incompleteEntry(s, pick) ? pick : suggested;
  }
  return profileRegistration() ? filterProfileRoster(s, teamId, [...out, ...pick], resolvedRound === 'ks' ? 'candidates' : 'registered', by, true, size) : out;
}

/** Why an entry the user hands in does not stand, or null. */
export function checkEntry(s: LeagueState, teamId: TeamId, ids: PlayerId[], by?: string, round?: SeriesResult['round']): string | null {
  const resolvedRound = roundOf(s, teamId, round), size = entryRules(resolvedRound).registered;
  const ok = new Set(entryCandidates(s, teamId, by, resolvedRound));
  if (new Set(ids).size !== ids.length || ids.some((id) => !ok.has(id))) return __i18n_k("league.postentry.text.6fa5ccf1");
  if (ids.length > size) return __i18n_k("league.postentry.text.51d475e7", { max: size });
  if (ids.length < entryMinimums(s).players) return __i18n_k("league.postentry.text.1716fc61", { min: entryMinimums(s).players });
  const pitchers = ids.filter((id) => isPitcher(s.players[id]!)).length;
  if (pitchers < entryMinimums(s).pitchers || ids.length - pitchers < entryMinimums(s).hitters) return __i18n_k("league.postentry.text.19606fb4", { pitchers: entryMinimums(s).pitchers, hitters: entryMinimums(s).hitters });
  const majorProblem = majorActiveProblem(s, teamId, ids, by ?? registrationDate(s));
  if (majorProblem) return majorRosterProblemText(majorProblem);
  const profileProblem = profileRosterProblem(s, teamId, ids, resolvedRound === 'ks' ? 'candidates' : 'registered', by, true, size);
  if (profileProblem) return registrationProblemText(profileProblem);
  return null;
}

/** Registers `ids` as the club's first team for the series (the regular-season one kept to give back). */
export function applyEntry(s: LeagueState, teamId: TeamId, ids: PlayerId[], round: SeriesResult['round'], by?: string) {
  if (profileRegistration() || majorRosterPolicy(s)) {
    const date = by ?? s.bracket?.live.find((x) => [x.high, x.low].includes(teamId))?.date ?? registrationDate(s);
    const problem = checkEntry(s, teamId, ids, date, round);
    if (problem) throw new Error(problem);
    if (round !== 'ks') noteProfileDemotions(s, teamId, ids, date);
  }
  const e = stateOf(s);
  const r = s.rosters[teamId]!;
  (e.before ??= {})[teamId] ??= [...r.active];
  (e.round ??= {})[teamId] = round;
  const leaving = r.active.filter((id) => !ids.includes(id));
  r[farmLevel().rosterKey] = [...r[farmLevel().rosterKey].filter((id) => !ids.includes(id)), ...leaving];
  r.third = r.third.filter((id) => !ids.includes(id));
  r.active = [...ids];
}

/** The entry decision for the user's club before a series. */
export function entryDecision(s: LeagueState, round: SeriesResult['round'], opp: TeamId, by?: string): Decision {
  const teamId = s.user!.teamId;
  const candidates = entryCandidates(s, teamId, by, round);
  const late = registeredIds(s, teamId).filter((id) => entryProblem(s, teamId, id, by, round) === 'late');
  // 2.0.47: those out now who are back by the first game, with the day.
  const back = Object.fromEntries(candidates.map((id) => [id, backOn(s, id)]).filter((x): x is [PlayerId, string] => typeof x[1] === 'string'));
  return { kind: 'postEntry', round, opp, candidates, late, size: entryRules(round).registered, suggested: suggestedEntry(s, teamId, by, round), ...(by ? { from: by } : {}), ...(Object.keys(back).length ? { back } : {}) };
}

/** A new round's series: every club in them hands in its entry (the user's club through a decision with `stops`). */
export function openEntries(s: LeagueState, series: { round: SeriesResult['round']; high: TeamId; low: TeamId; date?: string }[], stops: boolean) {
  const me = s.user?.teamId;
  for (const x of series)
    for (const [teamId, opp] of [
      [x.high, x.low],
      [x.low, x.high],
    ] as const) {
      if (!s.rosters[teamId] || stateOf(s).round?.[teamId] === x.round) continue;
      if (x.date && majorRosterPolicy(s) && incompleteEntry(s, chooseEntry(s, teamId, x.date, x.round))) {
        fillMlbInjuryEntries(s, teamId, x.round, x.date);
      }
      if (teamId !== me) applyEntry(s, teamId, chooseEntry(s, teamId, x.date, x.round), x.round, x.date);
      else if (stops && stopsOf(s).includes('postEntry') && !s.pending) s.pending = entryDecision(s, x.round, opp, x.date);
      else applyEntry(s, teamId, suggestedEntry(s, teamId, x.date, x.round), x.round, x.date);
    }
}

/** The user's entry decision still open when the postseason is played through: the suggestion stands. */
export function settleOurEntry(s: LeagueState) {
  const d = s.pending;
  if (d?.kind !== 'postEntry' || !s.user) return;
  s.pending = null;
  applyEntry(s, s.user.teamId, d.suggested.filter((id) => !entryProblem(s, s.user!.teamId, id, d.from, d.round)), d.round, d.from);
}

/** The postseason is over: each club gets its regular-season first team back (those still with it). */
export function restoreFirstTeams(s: LeagueState) {
  const e = s.postEntry;
  if (!e?.before) return;
  for (const [teamId, ids] of Object.entries(e.before)) {
    const r = s.rosters[teamId];
    if (!r) continue;
    const back = ids.filter((id) => r.active.includes(id) || r[farmLevel().rosterKey].includes(id) || r.third.includes(id));
    const leaving = r.active.filter((id) => !back.includes(id));
    r[farmLevel().rosterKey] = [...r[farmLevel().rosterKey].filter((id) => !back.includes(id)), ...leaving];
    r.third = r.third.filter((id) => !back.includes(id));
    r.active = back;
  }
  delete e.before;
}

/** 2.0.47: a postseason game day — an injury that has healed, a stay in the futures or a suspension by date that has
    run out, and a national-team call that is over end (the regular season's day does this in season.ts, discipline.ts
    and scandals.ts). A player in his club's entry plays again from today. */
export function postseasonUpkeep(s: LeagueState, date: string) {
  for (const [id, i] of Object.entries(s.injuries)) if (i.until <= date) delete s.injuries[id];
  for (const [id, d] of Object.entries(s.discipline ?? {})) if (d.until <= date) delete s.discipline![id];
  for (const [id, x] of Object.entries(s.suspended ?? {})) if (!x.games && x.until && x.until <= date) delete s.suspended![id];
  for (const [id, until] of Object.entries(s.away)) if (until < date) delete s.away[id];
}
