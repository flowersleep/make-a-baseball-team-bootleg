/* The front office desk (the user's choices from the FrontBaseball mockups, 2.0.90-club.2):
   - the owner's season goals, once talked up or down before the first game;
   - the secretary: kinds of decisions handed over, answered with the game's own recommendation (autoDecision);
   - the trade deadline: buy, hold or sell, chosen in the two weeks before it;
   - the club's rules (fines), set before the season, with their effects on injuries and trouble;
   - the manager's meeting: questions answered from the club's own numbers.
   Club content: without it nothing here moves the game. With no choice made, every factor is 1, so the simulation
   is the game's own. */
import { hashUnit } from '../draftroom';
import { clubContentEnabled } from '../content/flags';
import { clubState } from './fans';
import { rules } from '../rules/profile';
import { today } from './entry';
import { ageIn } from './players';
import { currentStandings } from './season';
import { orgPlayers, type Decision, type LeagueState } from './state';
import type { PlayerId } from '../model/types';

const year = (s: LeagueState) => s.offseason?.year ?? s.year;
const userGames = (s: LeagueState) => {
  const row = currentStandings(s).find((r) => r.teamId === s.user?.teamId);
  return row ? row.w + row.l + row.t : 0;
};

// ── Season goals ────────────────────────────────────────────────────────────────────────────────────

export type GoalTalk = 'accept' | 'raise' | 'lower';

/** The goals can be talked about once a season, before the club's first game. */
export function canTalkGoals(s: LeagueState): boolean {
  const u = s.user;
  return clubContentEnabled() && !!u?.goals && u.goals.year === s.year && s.phase === 'regular' && userGames(s) === 0 && u.goalTalk?.year !== s.year;
}

/** Chance the owner agrees to lower the rank goal: trust and the GM's standing. */
export function lowerChance(s: LeagueState): number {
  const u = s.user!;
  return Math.max(0.1, Math.min(0.85, 0.15 + ((u.trust ?? 50) - 40) / 80 + ((u.industry ?? 50) - 50) / 200));
}

export function talkGoals(s: LeagueState, choice: GoalTalk): void {
  if (!canTalkGoals(s)) return;
  const u = s.user!, g = u.goals!;
  const clubs = currentStandings(s).length || s.teams.length;
  let ok = true;
  if (choice === 'raise' && g.rank > 1) {
    g.rank -= 1;
    u.trust = Math.min(100, (u.trust ?? 50) + 3);
  } else if (choice === 'lower') {
    ok = hashUnit(`${s.seed}|goal-talk|${u.teamId}|${s.year}`) < lowerChance(s);
    if (ok) g.rank = Math.min(clubs, g.rank + 1);
    else u.trust = Math.max(0, (u.trust ?? 50) - 2);
  }
  u.goalTalk = { year: s.year, choice, ok };
}

// ── The secretary ───────────────────────────────────────────────────────────────────────────────────

/** What can be handed over, and the decisions each covers. Foreign signings, free agency and the draft stay the GM's. */
export const DELEGATE_AREAS = {
  salaries: ['salaries'],
  foreignRenew: ['foreignRenew'],
  roster: ['roster', 'foreignCut', 'faProtect', 'secondProtect'],
  military: ['military'],
  development: ['development', 'devFall', 'devAbl', 'developmentRights', 'camp'],
  released: ['released', 'tryout'],
  incidents: ['scandal', 'dispute', 'meddle', 'broker', 'retire'],
} as const satisfies Record<string, readonly Decision['kind'][]>;
export type DelegateArea = keyof typeof DELEGATE_AREAS;
export const DELEGATE_ORDER = Object.keys(DELEGATE_AREAS) as DelegateArea[];

export const areaOf = (kind: Decision['kind']): DelegateArea | null =>
  DELEGATE_ORDER.find((a) => (DELEGATE_AREAS[a] as readonly string[]).includes(kind)) ?? null;

/** The pending decision is the secretary's to answer. */
export function delegated(s: LeagueState): boolean {
  const area = s.pending ? areaOf(s.pending.kind) : null;
  return clubContentEnabled() && !!area && !!s.user?.delegate?.includes(area);
}

export function setDelegate(s: LeagueState, area: DelegateArea, on: boolean): void {
  const u = s.user;
  if (!u || !DELEGATE_ORDER.includes(area)) return;
  const set = new Set(u.delegate ?? []);
  if (on) set.add(area); else set.delete(area);
  u.delegate = DELEGATE_ORDER.filter((a) => set.has(a));
}

/** After the secretary answered: one line in the record (the last 20 kept). */
export function noteDelegated(s: LeagueState, kind: Decision['kind']): void {
  const u = s.user, area = areaOf(kind);
  if (!u || !area) return;
  (u.delegateLog ??= []).push({ date: today(s), area, kind });
  if (u.delegateLog.length > 20) u.delegateLog.splice(0, u.delegateLog.length - 20);
}

// ── The trade deadline ──────────────────────────────────────────────────────────────────────────────

export type DeadlinePlan = 'buy' | 'hold' | 'sell';
export const DEADLINE_DAYS = 14;

const deadlineDate = (s: LeagueState) => `${s.year}-${rules().trade.deadline}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Days left to the deadline while the choice is open, else null. */
export function deadlineWindow(s: LeagueState): number | null {
  const u = s.user;
  if (!clubContentEnabled() || !u || s.phase !== 'regular' || u.deadlinePlan?.year === s.year || !rules().trade?.deadline) return null;
  const left = daysBetween(today(s), deadlineDate(s));
  return left >= 0 && left <= DEADLINE_DAYS ? left : null;
}

/** Veterans whose contract ends this season (the ones a sale puts on the block). */
export function expiringVeterans(s: LeagueState): PlayerId[] {
  const u = s.user!;
  return orgPlayers(s, u.teamId).filter((p) => {
    const last = Math.max(...(p.contract?.salaries ?? []).map((x) => x.season), 0);
    return last === s.year && ageIn(p, s.year) >= 30 && p.origin.kind !== 'foreign';
  }).map((p) => p.id);
}

export function chooseDeadline(s: LeagueState, plan: DeadlinePlan): PlayerId[] {
  if (deadlineWindow(s) === null) return [];
  const u = s.user!, club = clubState(s, u.teamId);
  let listed: PlayerId[] = [];
  if (plan === 'buy') {
    club.popularity += 2;
    u.trust = Math.min(100, (u.trust ?? 50) + (u.settings.parentType === 'conglomerate' ? 2 : 1));
  } else if (plan === 'sell') {
    club.popularity = Math.max(0, club.popularity - 3);
    if (u.settings.parentType !== 'conglomerate') u.trust = Math.min(100, (u.trust ?? 50) + 1);
    listed = expiringVeterans(s);
    u.tradeBlock = [...new Set([...(u.tradeBlock ?? []), ...listed])];
  }
  u.deadlinePlan = { year: s.year, plan };
  return listed;
}

// ── The club's rules ────────────────────────────────────────────────────────────────────────────────

export type RuleLevel = 0 | 1 | 2;
export interface ClubRules { slide: RuleLevel; conduct: RuleLevel; offField: RuleLevel }
export const RULE_KEYS = ['slide', 'conduct', 'offField'] as const;
export const RECOMMENDED_RULES: ClubRules = { slide: 1, conduct: 1, offField: 2 };

/** Set before the season's first game (and all winter). */
export const rulesOpen = (s: LeagueState) => clubContentEnabled() && !!s.user && (s.phase === 'offseason' || userGames(s) === 0);

export function setClubRules(s: LeagueState, next: ClubRules): void {
  if (!rulesOpen(s)) return;
  const clean = (x: number): RuleLevel => (x >= 2 ? 2 : x >= 1 ? 1 : 0);
  s.user!.clubRules = { slide: clean(next.slide), conduct: clean(next.conduct), offField: clean(next.offField), year: year(s) };
}

const ruleOf = (s: LeagueState) => (clubContentEnabled() ? s.user?.clubRules : undefined);

/** Fewer injuries at our club from the slide rule (a share taken off the risk). */
export const ruleInjuryCut = (s: LeagueState, teamId: string | null | undefined) =>
  teamId && teamId === s.user?.teamId ? [0, 0.03, 0.05][ruleOf(s)?.slide ?? 0]! : 0;

/** Off-field trouble at our club, as a factor on the daily chance. */
export const ruleTroubleFactor = (s: LeagueState) => [1, 0.85, 0.7][ruleOf(s)?.offField ?? 0]!;

/** How strict the rules are overall (0–6): the veterans grumble from 4 up. */
export const ruleStrictness = (s: LeagueState) => {
  const r = ruleOf(s);
  return r ? r.slide + r.conduct + r.offField : 0;
};

// ── The manager's meeting ───────────────────────────────────────────────────────────────────────────

export type MeetingTopic = 'status' | 'urgent' | 'young' | 'pitching' | 'hitting';
export const MEETING_TOPICS: readonly MeetingTopic[] = ['status', 'urgent', 'young', 'pitching', 'hitting'];

export interface MeetingAnswer { key: string; vars: Record<string, string | number> }

/** The manager's answer from the club's numbers: a message key under port.content.meeting.answer and its values. */
export function meetingAnswer(s: LeagueState, topic: MeetingTopic): MeetingAnswer {
  const u = s.user!;
  const table = currentStandings(s);
  const row = table.find((r) => r.teamId === u.teamId);
  const n = Math.max(1, table.length);
  const perGame = (x: number, r: { w: number; l: number; t: number }) => x / Math.max(1, r.w + r.l + r.t);
  const rsRank = row ? 1 + table.filter((r) => perGame(r.rs, r) > perGame(row.rs, row)).length : n;
  const raRank = row ? 1 + table.filter((r) => perGame(r.ra, r) < perGame(row.ra, row)).length : n;
  switch (topic) {
    case 'status': {
      const games = row ? row.w + row.l + row.t : 0;
      if (!row || games === 0) return { key: 'statusPre', vars: { goal: u.goals?.rank ?? n } };
      const goal = u.goals?.rank ?? n;
      return { key: row.rank <= goal ? 'statusAhead' : 'statusBehind', vars: { rank: row.rank, w: row.w, l: row.l, goal } };
    }
    case 'urgent':
      return { key: raRank > rsRank ? 'urgentPitching' : 'urgentHitting', vars: { rs: rsRank, ra: raRank } };
    case 'young': {
      const young = orgPlayers(s, u.teamId).filter((p) => ageIn(p, s.year) <= 24)
        .sort((a, b) => b.scouting.futureValue - a.scouting.futureValue)[0];
      return young ? { key: 'young', vars: { name: young.name, age: ageIn(young, s.year) } } : { key: 'youngNone', vars: {} };
    }
    case 'pitching':
      return { key: raRank <= Math.ceil(n / 3) ? 'pitchingGood' : raRank > n - Math.ceil(n / 3) ? 'pitchingBad' : 'pitchingMid', vars: { rank: raRank } };
    case 'hitting':
      return { key: rsRank <= Math.ceil(n / 3) ? 'hittingGood' : rsRank > n - Math.ceil(n / 3) ? 'hittingBad' : 'hittingMid', vars: { rank: rsRank } };
  }
}
