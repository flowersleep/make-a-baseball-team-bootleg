import { noteInsuredDamage } from './club-insurance';
import { profileAcquisitionDate } from './profile-calendar';
import { facilitySpec } from './facilities';
import { payProfileUserExpense } from './profile-user-payment';
import { leagueProfile } from '../rules/profile';
import type { Climate } from '../rules/clubs';
import { KBO_WEATHER_CHANCES, KBO_TYPHOON, KBO_RAIN_IN_GAME, KBO_DOUBLEHEADER } from '../rules/profiles/kbo-weather';
import { nativeWeatherRepairNote } from './weather-messages';
import { syncCampus } from './club-campus';
import { k as __i18n_k } from '../i18n/index';
/* 2.0.59 (the user's request): games called off for the weather — rain (우천 취소), a heat wave (폭염 취소) and, in the
   north of a unified Korea, snow and cold (폭설·한파 취소) — weighted by where the home ballpark is: the south coast
   and the islands get the most rain, the 대구 basin and 광주 the worst heat, the north the cold of March, April,
   October and November, more the further north. A dome is never called off.

   A called-off game goes to the end of the season (the KBO's 잔여 경기 일정): the first day after the season's own
   last date when neither club plays — that period has no rest days. A game called off again goes on later again, at
   most twice; then it is played whatever the sky. First-team regular-season games only; the draws are the game's
   own (its id), so the same seed calls off the same games. Monthly chances are game assumptions shaped on the KBO's
   recent seasons (40–60 games called off a season, most in the July rains).

   Later the same version (the user's request): rain that comes during a game — before five innings 노게임 (played
   again like a game called off), after them 강우 콜드 (the score stands, a tie a draw) or, when the visitors have just
   tied or taken the lead in an inning the home side has not batted in, 서스펜디드: finished from there the next time
   the two meet (or on a makeup day), before that day's game, with the lineups it stopped with. And 더블헤더: a game called off goes to the next day of
   the same series as the day's first game (not in the July–August heat, the KBO's 혹서기). Game assumptions on the
   KBO's rules (야구규칙 7.01·7.02). */
import { rng } from '../draftroom';
import type { TeamId } from '../model/types';
import type { GameOut, PlayEvent } from './engine/types';
import { addAlert } from './alerts';
import { FACILITIES } from './facilities';
import type { ScheduledGame } from './schedule';
import type { LeagueState } from './state';
import { isTiebreaker } from './tiebreak';

export type Weather = 'rain' | 'heat' | 'snow' | 'typhoon';

/** Legacy exports are compatibility aliases only, never runtime profile fallbacks. */
export const RAIN_IN_GAME = KBO_RAIN_IN_GAME;
export const DOUBLEHEADER = KBO_DOUBLEHEADER;
export const WEATHER = KBO_WEATHER_CHANCES;
export const TYPHOON = KBO_TYPHOON;

/** The home city of a club (ours, the twelfth, the north's; the others by id). */
function homeCity(s: LeagueState, teamId: TeamId): string | undefined {
  if (s.user?.teamId === teamId) return s.user.settings.cityId;
  if (s.twelve?.teamId === teamId) return s.twelve.cityId;
  const north = s.unified?.clubs.find((c) => c.teamId === teamId);
  if (north) return north.cityId;
  return undefined;
}

type Zone = string;
export const zoneOf = (s: LeagueState, teamId: TeamId): Zone => {
  const city = homeCity(s, teamId);
  return (city && leagueProfile().clubData.weather.cityZones[city]) || leagueProfile().clubData.weather.clubZones[teamId] || leagueProfile().clubData.weather.defaultZone;
};
export const climateOf = (s: LeagueState, teamId: TeamId): Climate => leagueProfile().clubData.weather.zones[zoneOf(s, teamId)]!;

/** A typhoon that comes in on `date`: how many days it stays and the zones in its path. */
function typhoonFrom(s: LeagueState, date: string): { days: number; zones: Set<Zone> } | null {
  const TYPHOON = leagueProfile().weather?.typhoon;
  if (!TYPHOON || !TYPHOON.months.includes(Number(date.slice(5, 7)))) return null;
  const r = rng(`${s.seed}|typhoon|${date}`);
  if (r() >= TYPHOON.perDay) return null;
  const days = TYPHOON.minimumDays + Math.floor(r() * (TYPHOON.maximumDays - TYPHOON.minimumDays + 1));
  const zones = new Set((Object.keys(TYPHOON.path) as Zone[]).filter((z) => r() < (TYPHOON.path[z] ?? 0)));
  return { days, zones };
}

/** The zones a typhoon is over on `date` (one that came in today or in the two days before), or null. */
export function typhoonOn(s: LeagueState, date: string): Set<Zone> | null {
  const policy = leagueProfile().weather;
  if (!policy) return null;
  for (let k = 0; k < policy.typhoon.maximumDays; k++) {
    const t = typhoonFrom(s, addDays(date, -k));
    if (t && k < t.days) return t.zones;
  }
  return null;
}

const postponedTimes = (id: string) => Number(id.match(/-r(\d+)$/)?.[1] ?? 0);
const baseId = (id: string) => id.replace(/-r\d+$/, '');

/** Explicit policies avoid inferring Japanese roof status from editable stadium names. */
function isDome(s: LeagueState, teamId: TeamId) {
  const park = s.teams.find((t) => t.id === teamId)?.stadium;
  if (leagueProfile().weather?.dome.detection === 'explicit-size-or-profile') {
    if (park?.size !== undefined) return park.size === 'dome';
    return leagueProfile().clubData.weather.domeClubIds?.includes(teamId) ?? false;
  }
  return park?.size === 'dome' || /돔|Dome/.test(park?.name ?? '');
}

/** A suspended game being finished. */
export const isResumed = (id: string) => /-s$/.test(id);

/** Whether the weather calls off this game today, and why. */
export function weatherFor(s: LeagueState, g: ScheduledGame): Weather | null {
  const WEATHER = leagueProfile().weather?.cancellations;
  if (!WEATHER) return null;
  if (postponedTimes(g.id) >= WEATHER.maxPostponed || isResumed(g.id)) return null;
  if (isDome(s, g.home)) return null;
  // A typhoon over the park: called off, whatever else.
  if (typhoonOn(s, g.date)?.has(zoneOf(s, g.home))) return 'typhoon';
  const month = Number(g.date.slice(5, 7));
  const c = climateOf(s, g.home);
  const x = rng(`${s.seed}|weather|${g.id}`)();
  const rain = (WEATHER.rain[month] ?? 0) * c.rain,
    heat = (WEATHER.heat[month] ?? 0) * c.heat,
    snow = (WEATHER.snow[month] ?? 0) * c.snow;
  if (x < snow) return 'snow';
  if (x < snow + heat) return 'heat';
  if (x < snow + heat + rain) return 'rain';
  return null;
}

/** Rain that comes during this game: the inning it stops play in, after the top half or the whole inning; or null. */
export function rainDuring(s: LeagueState, g: ScheduledGame): { inning: number; top: boolean } | null {
  const policy = leagueProfile().weather;
  if (!policy) return null;
  const WEATHER = policy.cancellations, RAIN_IN_GAME = policy.rainDuring;
  if (isResumed(g.id) || isDome(s, g.home)) return null;
  const r = rng(`${s.seed}|rain-in-game|${g.id}`);
  if (r() >= (WEATHER.rain[Number(g.date.slice(5, 7))] ?? 0) * climateOf(s, g.home).rain * RAIN_IN_GAME.share) return null;
  return { inning: RAIN_IN_GAME.from + Math.floor(r() * (RAIN_IN_GAME.to - RAIN_IN_GAME.from + 1)), top: r() < 0.5 };
}

export type Ruling = { kind: 'final' | 'noGame' | 'suspended'; inning: number; top: boolean } | null;

/** What rain at `at` makes of a game that went as `away`/`home` (its line score played out): nothing if the game was
    over by then; before five innings (four and a half with the home side ahead) no game; after the whole inning the
    score stands; after its top half, the home side ahead — over; the visitors having just tied or gone ahead —
    suspended; else the score of the last whole inning stands. */
export function callRuling(away: number[], home: number[], at: { inning: number; top: boolean }): Ruling {
  const n = away.length,
    I = at.inning;
  if (I > n || (I === n && (at.top ? home.length < n : true)) || (!at.top && home.length < I)) return null;
  const sum = (xs: number[], k: number) => xs.slice(0, k).reduce((a, x) => a + x, 0);
  if (!at.top) return I >= 5 ? { kind: 'final', inning: I, top: false } : { kind: 'noGame', inning: I, top: false };
  const a = sum(away, I),
    a0 = sum(away, I - 1),
    h = sum(home, I - 1);
  if (h > a) return I >= 5 ? { kind: 'final', inning: I, top: true } : { kind: 'noGame', inning: I, top: true };
  if (I - 1 < 5) return { kind: 'noGame', inning: I, top: true };
  if (a > a0 && a0 <= h) return { kind: 'suspended', inning: I, top: true };
  return { kind: 'final', inning: I - 1, top: false };
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** The day a called-off game is played: from September a free Monday (the KBO's late-season Monday games), else the
    first day after the season's own last date — after today, and when neither club plays. */
function makeupDate(s: LeagueState, g: ScheduledGame, today: string): string {
  const own = s.schedule.filter((x) => !/-(r\d+|s)$/.test(x.id) && !isTiebreaker(x.id)).reduce((a, x) => (x.date > a ? x.date : a), today);
  const busy = new Set(s.schedule.filter((x) => x.home === g.home || x.away === g.home || x.home === g.away || x.away === g.away).map((x) => x.date));
  const policy = leagueProfile().weather;
  const september = policy ? `${today.slice(0, 4)}-${policy.makeup.freeWeekdayFrom}` : '';
  const monday = (d: string) => policy !== null && new Date(`${d}T12:00:00Z`).getUTCDay() === policy.makeup.freeWeekday;
  let d = addDays(today, 1);
  while (busy.has(d) || (d <= own && !(monday(d) && d >= september))) d = addDays(d, 1);
  return d;
}

const plays = (x: ScheduledGame, t: TeamId) => x.home === t || x.away === t;
const samePair = (x: ScheduledGame, g: ScheduledGame) => plays(x, g.home) && plays(x, g.away);

/** The two clubs' next game within `days` — a day of the same series — when it is their only game that day. */
function nextMeeting(s: LeagueState, g: ScheduledGame, today: string, days: number): ScheduledGame | undefined {
  const next = s.schedule.find((x, i) => i >= s.next && x !== g && x.date > today && x.date <= addDays(today, days) && samePair(x, g) && !isTiebreaker(x.id));
  if (!next || s.schedule.some((x) => x !== next && x.date === next.date && (plays(x, g.home) || plays(x, g.away)))) return undefined;
  return next;
}

/** Puts `moved` on its day, before that day's games (a doubleheader's first game, a suspended game's end). */
function insertFirst(s: LeagueState, moved: ScheduledGame) {
  let at = s.schedule.findIndex((x, i) => i >= s.next && x.date >= moved.date);
  if (at < 0) at = s.schedule.length;
  s.schedule.splice(at, 0, moved);
}

/** Today's game at `s.next` is called off (or rain made it no game): it leaves today and goes on its makeup day — the
    next day of its series as a doubleheader's first game when it can. */
export function postpone(s: LeagueState, why: Weather, today: string, noGameIn?: number) {
  const g = s.schedule[s.next]!;
  s.schedule.splice(s.next, 1);
  const DOUBLEHEADER = leagueProfile().weather?.doubleheader;
  const dh = DOUBLEHEADER && why !== 'typhoon' && !DOUBLEHEADER.offMonths.includes(Number(today.slice(5, 7))) && !postponedTimes(g.id) ? nextMeeting(s, g, today, DOUBLEHEADER.withinDays) : undefined;
  const to = dh ? dh.date : makeupDate(s, g, today);
  insertFirst(s, { ...g, id: `${baseId(g.id)}-r${postponedTimes(g.id) + 1}`, date: to });
  (s.calledOff ??= []).push({ id: g.id, date: today, home: g.home, away: g.away, why, to, ...(dh ? { dh: true } : {}), ...(noGameIn ? { noGame: true } : {}) });
  const me = s.user?.teamId;
  if (me && (g.home === me || g.away === me)) {
    const opp = s.teams.find((t) => t.id === (g.home === me ? g.away : g.home))?.short ?? '';
    const park = s.teams.find((t) => t.id === g.home)?.stadium.name ?? '';
    const title = noGameIn ? __i18n_k("league.weather.text.b53333ba", { opp }) : why === 'rain' ? __i18n_k("league.weather.text.7833e9a9", { opp }) : why === 'heat' ? __i18n_k("league.weather.text.1f19a24e", { opp }) : why === 'typhoon' ? __i18n_k("league.weather.text.f22de627", { opp }) : __i18n_k("league.weather.text.923eee13", { opp });
    const day = (d: string) => d.slice(5).replace('-', '/');
    const lines = [noGameIn ? __i18n_k("league.weather.text.cc9bad43", { date: day(today), park, inning: noGameIn, to: day(to) }) : __i18n_k("league.weather.text.a1812490", { date: day(today), park, to: day(to) })];
    if (dh) lines.push(__i18n_k("league.weather.text.8b4c4174", { to: day(to) }));
    addAlert(s, { id: `called-off-${g.id}-${today}`, date: today, kind: 'season', title, lines });
  }
}

/** A suspended game: its whole play (drawn on the day, so its first part is what was played), kept until the day it
    is finished — the two clubs' next meeting (else a makeup day) — and played before that day's game. */
export interface SuspendedGame {
  from: string;
  at: { inning: number; top: boolean };
  /** The score when it stopped (away, home). */
  score: [number, number];
  out: GameOut;
  log?: PlayEvent[];
}

export function suspend(s: LeagueState, out: GameOut, log: PlayEvent[] | undefined, today: string) {
  const g = s.schedule[s.next]!;
  // It leaves today for the day it is finished (one game on the schedule, as a game called off).
  s.schedule.splice(s.next, 1);
  const at = out.called!;
  const score: [number, number] = [out.away.lineScore.slice(0, at.inning).reduce((a, x) => a + x, 0), out.home.lineScore.slice(0, at.inning - 1).reduce((a, x) => a + x, 0)];
  const to = nextMeeting(s, g, today, 366)?.date ?? makeupDate(s, g, today);
  const id = `${baseId(g.id)}-s`;
  insertFirst(s, { ...g, id, date: to });
  (s.suspendedGames ??= {})[id] = { from: today, at: { inning: at.inning, top: at.top }, score, out, ...(log ? { log } : {}) };
  const me = s.user?.teamId;
  if (me && (g.home === me || g.away === me)) {
    const opp = s.teams.find((t) => t.id === (g.home === me ? g.away : g.home))?.short ?? '';
    const day = (d: string) => d.slice(5).replace('-', '/');
    addAlert(s, {
      id: `suspended-${g.id}`,
      date: today,
      kind: 'season',
      title: __i18n_k("league.weather.text.25c0d49d", { opp }),
      lines: [__i18n_k("league.weather.text.8d8e0633", { inning: at.inning, away: score[0], home: score[1], to: day(to) })],
    });
  }
}

/** A game rain called after five innings, to the user: the score stands. */
export function calledGameNote(s: LeagueState, out: GameOut, g: ScheduledGame, today: string) {
  const me = s.user?.teamId;
  if (!me || !out.called || (g.home !== me && g.away !== me)) return;
  const opp = s.teams.find((t) => t.id === (g.home === me ? g.away : g.home))?.short ?? '';
  const ours = g.home === me ? out.home.runs : out.away.runs,
    theirs = g.home === me ? out.away.runs : out.home.runs;
  addAlert(s, {
    id: `rain-called-${g.id}`,
    date: today,
    kind: 'season',
    title: __i18n_k("league.weather.text.29563a62", { opp }),
    lines: [ours === theirs ? __i18n_k("league.weather.text.77bf8121", { inning: out.called.inning, ours, theirs }) : __i18n_k("league.weather.text.772c0f91", { inning: out.called.inning, ours, theirs, result: ours > theirs ? __i18n_k("league.weather.text.3b1908b7") : __i18n_k("league.weather.text.36260e2c") })],
    tone: ours > theirs ? 'good' : ours < theirs ? 'bad' : undefined,
  });
}

/** Our ballpark's facilities a typhoon can wreck. */
const BALLPARK_FACILITIES = (Object.keys(FACILITIES) as (keyof typeof FACILITIES)[]).filter((k) => FACILITIES[k].group === 'ballpark');

/** The day a typhoon comes in: through our city, it may wreck a part of the ballpark — a facility a level down, or
    (none to lose) a repair bill from the fund. */
export function typhoonDay(s: LeagueState, date: string) {
  const policy = leagueProfile().weather;
  if (!policy) return;
  const TYPHOON = policy.typhoon;
  const u = s.user;
  if (policy.dome.beforeDamageDraw && u && isDome(s, u.teamId)) return;
  const t = u ? typhoonFrom(s, date) : null;
  if (!u || !t || !t.zones.has(zoneOf(s, u.teamId)) || isDome(s, u.teamId)) return;
  const r = rng(`${s.seed}|typhoon-damage|${date}`);
  const lines = [__i18n_k("league.weather.text.64a11807", { days: t.days })];
  if (r() < TYPHOON.damage) {
    const built = BALLPARK_FACILITIES.filter((k) => (u.facilities?.[k] ?? 0) > 0);
    if (built.length) {
      const kind = built[Math.floor(r() * built.length)]!;
      const damagedLevel=u.facilities![kind]!;
      noteInsuredDamage(s,date,0,kind,damagedLevel,facilitySpec(kind).levels[damagedLevel-1]!.cost);
      u.facilities![kind] = u.facilities![kind]! - 1;
      syncCampus(s);
      lines.push(__i18n_k("league.weather.text.124f0633", { facility: FACILITIES[kind].label }));
    } else {
      const [lo, hi] = TYPHOON.repair;
      const cost = Math.round((lo + r() * (hi - lo)) / TYPHOON.repairStep) * TYPHOON.repairStep;
      if (!payProfileUserExpense(s, cost, 'club-operations', 'storm-repair', 'obligation')) u.fund -= cost;
      noteInsuredDamage(s,date,cost,undefined,undefined,0,s.profileCash?`common:${u.teamId}:${profileAcquisitionDate(s)}:${u.ledger.length}:storm-repair`:undefined);
      u.ledger.push({ year: s.year, label: __i18n_k("league.weather.text.2a3db7ab"), amount: -cost });
      lines.push(policy.repairNotice === 'legacy-krw'
        ? __i18n_k("league.weather.text.f3f62f86", { eok: Math.round(cost / 1000) / 10 })
        : nativeWeatherRepairNote(cost, leagueProfile().currency.storageUnit, leagueProfile().currency.code));
    }
  }
  addAlert(s, { id: `typhoon-${date}`, date, kind: 'season', title: __i18n_k("league.weather.text.ff4e0f68"), lines, tone: 'bad' });
}
