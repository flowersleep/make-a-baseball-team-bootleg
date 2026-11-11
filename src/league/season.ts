import {checkClubEvent} from './club-events';
import {finishDeadline,skippedDeadlineDates,prepareUpcomingDeadline} from './club-deadline';
import { observeClubInsurance } from './club-insurance';
import { recordObservations } from './club-observations';
import { leagueProfile, rules } from '../rules/profile';
import { createMajorOwnershipIndex, type MajorOwnershipIndex } from './profile-major-ownership';
import { withMajorOwnershipScope } from './profile-ownership-scope';
import { calendarPolicy, profileCalendarDate } from './profile-calendar';
import { profileSigningRoom } from './profile-organization';
import { beginProfileGameDay, finishProfileGameDay } from './profile-game-calendar';
import { profileActivityCheck } from './profile-registration';
import { profileGameContext } from './profile-founding';
import { profileStandings } from './profile-standings';
import { majorRosterPolicy, majorRosterLimits, majorActiveProblem, majorRosterProblemText, majorReserveIds, majorRegistrationAvailable } from './profile-major-roster';
import { commitProfileGameReserve, planProfileGameReserve } from './profile-mlb-game-roster';
import { noteProfileDemotions, profileDevelopmentProblem, profileRegistration, promoteProfileDevelopment, registrationDate } from './profile-registration';
import { gameRules } from '../rules/game';
import { farmLevel } from './farm';
import { pitchedProfileFarmToday } from './profile-farm';
import { snapshotProfileBoardProspects, noteProfileBoardOpeningRoster } from './profile-board-prospects';
import { k as __i18n_k } from '../i18n/index';
/* The regular season, one game day at a time: registered days, games, injuries and roster moves. */
import { recordVenues } from './venues';
import { logGame, notePart, partFor } from './gamelog';
import { farmMonth } from './farmreport';
import { addBatted, emptyBatted } from './battedball';
import { addField, emptyField } from './fielding';
import { layoutOf } from './layout';
import { rng } from '../draftroom';
import type { Player, PlayerId, TeamId } from '../model/types';
import { draftWatchDay } from './draftlog';
import { captainDay } from './captains';
import { adaptDay } from './adapt';
import { freakDay } from './freak';
import { simulateGame } from './engine/game';
import { profileFraming } from './profile-umpiring';
import { emptySplit, type GameIn, type GameOut, type PlayEvent, type Splits, type TeamBox } from './engine/types';
import { compactBox, isUserGame, keepBox } from './boxscore';
import { gameMoments, milestone } from './milestones';
import { gameNews, milestoneNews, monthNews } from './news';
import { parkFactor } from './clubs';
import { assignSquads, futuresPreference, futuresSquad, makeFuturesLeague } from './futures';
import { available, cardFor, chooseActive, firstTeamSize, managerLean, matchInputs, pinnedIds, rotationFor, type IdleFarmInputs } from './manager';
import { eunneun } from './josa';
import { noteEligibility } from './postentry';
import { assignUnifiedLeagues } from './unified';
import { manualReplacements, MIN_FIRST_TEAM } from './entry';
import { ensureNumbers } from './numbers';
import { attendance, clubState, recordGate } from './fans';
import { staffOf } from './staff';
import { setGoals } from './parent';
import { aiDeadlineDeals, aiForeignChanges, aiTrades, processWaivers } from './trade';
import { aiOffers, OFFERS } from './offers';
import { tempForeignDay } from './tempforeign';
import { tired, travelCost } from './travel';
import { allStarDay } from './allstar';
import { draftClass } from './players';
import { applyCombine, combineDay } from './combine';
import { scandalDay, serveSuspensions } from './scandals';
import { disciplineDay } from './discipline';
import { viralDay } from './viral';
import { staffTroubleDay } from './stafftrouble';
import { rivalDay } from './rivals';
import { brawlGame } from './brawl';
import { protestGame } from './protests';
import { meddleDay } from './scenarios';
import { brokerDay } from './broker';
import { openBooks } from './finance';
import { recordProfileRegularGameCash } from './profile-cash-state';
import { rosterLimit } from './offseason';
import { finishEvent, marchEvents, nationalTeamBack, nationalTeamCalls, nationalTeamLeaves, takeNationalWatch } from './national';
import { currentValue, isForeign, isPitcher } from './players';
import { makeSchedule } from './schedule';
import { addTiebreaker, isTiebreaker } from './tiebreak';
import { legacySeason } from './legacy1982';
import { rulesFor } from '../rules/history';
import { addMeetings } from './matchups';
import { addInto, developmentIds, emptyBat, emptyPit, firstTeamIds, registeredIds, type FuturesSeason, type LeagueState, type SeasonLine } from './state';
import { devForeignSeason, isDevForeign } from './devforeign';
import { standings } from './standings';
import { ENGINE } from './tuning';
import { carryOverInjuries, offRoster, rollInjuries } from './injuries';
import { openForeignBooks } from './foreigncap';
import { assignLeagues, sidesOf, twelveClubs, twelveGames } from './twelve';
import { calledGameNote, callRuling, isResumed, postpone, rainDuring, suspend, typhoonDay, weatherFor } from './weather';
import { finishTrips, syncProfileTrips } from './training';
import { exhibitionDate, planExhibitions, playExhibitionDay } from './exhibition';
import { addSituations } from './engine/situation';
import { lifeDay } from './life';
import { alumniDay } from './alumni';
import { familyDay, familyGame, pruneFamilies } from './family';
import { featsGame } from './feats';
import { boardValue } from './era';
import { ballSeason, ballShift, ballTest } from './ball';
import { boardLeagues, framingWeight } from './board';
import { seasonMoods } from './contractmood';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);

export function startSeason(s: LeagueState) {
  // 2.0.6: family ties to men gone from the records over the winter.
  pruneFamilies(s);
  s.phase = 'regular';
  // 2.0.59: last season's games called off (weather.ts).
  delete s.calledOff;
  delete s.suspendedGames;
  // 1.9.5: a legacy league's opening day — the clubs founded this year, the year's names, the leagues, the rules.
  legacySeason(s);
  // Twelve clubs (V0.9): two leagues are drawn once, before the first twelve-club season.
  if (s.twelve?.format === 'two' && !s.twelve.leagues && twelveClubs(s)) s.twelve.leagues = assignLeagues(s);
  const teams = firstTeamIds(s);
  // 1.9.2, 통일 한국: the two leagues of eight, drawn before the first sixteen-club season.
  assignUnifiedLeagues(s);
  // 1.9.9: one league or two, as the board voted (board.ts).
  boardLeagues(s);
  // 1.9.1: any other league in two leagues (leagueSides) gets its own pairings.
  const sides = sidesOf(s);
  const twelve = twelveGames(s, teams, s.year);
  // 1.9.5: a league that plays history plays its year's number of games (80 in 1982 … 144 from 2015).
  const games = s.historical || boardValue('games', s.year) !== undefined ? rulesFor(s.year).gamesPerClub : undefined;
  s.schedule = makeSchedule(teams, s.year, s.seed, twelve, games, !twelve && sides ? teams.map((id) => (sides[id] === 'dream' ? 0 : 1)) : undefined, s.profileAssignments);
  // 2.0.70 (the user's request): the season's official ball, livelier or deader now and then (ball.ts).
  ballSeason(s, s.schedule[0]?.date ?? `${s.year}-03-28`);
  s.next = 0;
  s.scores = [];
  s.lines = {};
  s.arms = {};
  s.rotation = {};
  s.away = {};
  s.demoted = {};
  if (!calendarPolicy()) s.waivers = [];
  s.foreignChanges = {};
  delete s.brawls;
  delete s.asiaChanges;
  s.marketDone = [];
  s.postseason = [];
  s.countedThrough = null;
  // Operations from last season can run past opening day (injuries.ts).
  carryOverInjuries(s, s.schedule[0]?.date);
  // The March tournament is over before opening day; a few come back hurt (V0.12).
  for (const e of marchEvents(s.year)) finishEvent(s, e);
  // A dated profile programme can continue through spring games and opening day.
  if (calendarPolicy()) syncProfileTrips(s, profileCalendarDate(s));
  else finishTrips(s, s.schedule[0]?.date ?? `${s.year}-03-01`);
  // Only registration changes in this batch; ownership stays fixed until later daily events.
  const openingOwnership = createMajorOwnershipIndex(s);
  for (const id of firstTeamIds(s)) setActive(s, id, chooseActive(s, id, openingOwnership ? { ownership: openingOwnership } : undefined), undefined, openingOwnership);
  if (s.league === 'mlb') snapshotProfileBoardProspects(s);
  // 2.0.39: the season's moods over money (a walk year, a big deal just signed, pay far over his play).
  seasonMoods(s);
  // The foreign players' salary cap: the season's books open with their guaranteed money (V0.7.8).
  openForeignBooks(s);
  s[farmLevel().seasonKey] = makeFuturesLeague(s);
  for (const t of s.teams) if (s.rosters[t.id]) assignSquads(s, t.id);
  ensureNumbers(s);
  // Every club's business side (fans, prices, staff) exists from its first season.
  for (const t of s.teams)
    if (s.rosters[t.id]) {
      clubState(s, t.id);
      staffOf(s, t.id);
    }
  s.gate = {};
  s.postseasonGate = 0;
  s.boxes = {};
  s.pbp = {};
  setGoals(s, s.year);
  if (s.user && s.user.firstTeamYear === s.year) milestone(s, s.year, __i18n_k("league.season.startSeason.8c583704", { year: s.year }), 'firstTeam');
  // The owner's budget for the season and season tickets (V0.12).
  openBooks(s);
  // 2.0.30: the spring games before opening day (exhibition.ts).
  planExhibitions(s);
  if (calendarPolicy()) {
    const old = s.profileCalendar;
    if (!old) s.profileCalendar = { year: s.year, date: exhibitionDate(s) ?? s.schedule[0]?.date ?? `${s.year}-03-01`, completed: [] };
    else if (old.year !== s.year) s.profileCalendar = { year: s.year, date: old.date, ...(old.closedThrough ? { closedThrough: old.closedThrough } : {}), completed: [] };
  }
}

// ── Futures league ──────────────────────────────────────────────────────────────────────────────

export function playFuturesDay(s: LeagueState, date: string, idleFarm?: IdleFarmInputs) {
  const level = farmLevel();
  const f = s[farmLevel().seasonKey];
  if (!f) return;
  const prefer = futuresPreference(s);
  while (f.next < f.schedule.length && f.schedule[f.next]!.date <= date) {
    const g = f.schedule[f.next]!;
    if (g.regulationInnings !== undefined && g.regulationInnings !== 7 && g.regulationInnings !== 9) throw new Error('Invalid farm regulation innings');
    const regulation: { regulationInnings?: 7 | 9 } = g.regulationInnings === undefined ? {} : { regulationInnings: g.regulationInnings };
    // Explicit profile games commit their input cursor only after both clubs are playable.
    // matchInputs advances rotation cursors, so validate against a private rotation map.
    const draft = level.emergencyRegisteredPitcher ? { ...s, rotation: { ...s.rotation } } : s;
    if (!level.emergencyRegisteredPitcher) f.next++;
    const { home, away } = matchInputs(
      draft,
      g.date,
      { teamId: g.home, ids: futuresSquad(s, g.home, g.date), rotationKey: `${g.home}:${level.rotationSuffix}`, prefer },
      { teamId: g.away, ids: futuresSquad(s, g.away, g.date), rotationKey: `${g.away}:${level.rotationSuffix}`, prefer },
      undefined, idleFarm,
    );
    if (!home || !away) {
      if (level.emergencyRegisteredPitcher) throw new Error(`Farm game ${g.id} on ${g.date} has no legal lineup for ${!home ? g.home : g.away}`);
      continue;
    }
    if (level.emergencyRegisteredPitcher) { s.rotation = draft.rotation; f.next++; }
    const out = simulateGame({ gameId: g.id, home, away, maxInnings: ENGINE.maxInnings, park: 1, ...regulation, ...profileFraming(s.year), rules: gameRules(profileGameContext(s, { year: s.year, homeId: g.home, awayId: g.away, phase: 'farm', legacyMaxInnings: ENGINE.maxInnings, ...regulation })) }, gameRng(s, g.id));
    recordObservations(out,g.date,f.lines);
    f.scores.push({ id: g.id, date: g.date, home: g.home, away: g.away, hs: out.home.runs, as: out.away.runs });
    const r = rng(`${s.seed}|injury|${g.id}`);
    for (const box of [out.home, out.away]) {
      record(s, box, g.date, f.lines);
      // 2.0.66 (the user's request): the futures player's last ten games and months, as the first team's (gamelog.ts).
      logGame(f.lines, box, g.date, box === out.home ? g.away : g.home, box === out.home);
      rollInjuries(s, box, g.date, r, (id, teamId) => lineOf(s, id, teamId), level.careerLevel);
    }
  }
}

/** Rest dates still have farm games and registration credit before their waiver deadline closes. */
export function beginProfileSeasonDay(s: LeagueState, date: string): boolean {
  const closed = s.profileCalendar?.closedThrough;
  const idleFarm: IdleFarmInputs | undefined = s.league === 'mlb' && closed && addDays(closed, 2) < date
    ? { batting: new Map(), rotations: new Map() } : undefined;
  return beginProfileGameDay(s, date, (idleDate) => {
    finishDeadline(s,idleDate);
    if (s.phase === 'regular' && s.schedule[0] && idleDate >= s.schedule[0].date) countDays(s, idleDate);
    playFuturesDay(s, idleDate, idleFarm);
  });
}

/** Also used after postseason games, so a later farm date never runs with an earlier roster. */
export function finishProfileSeasonDay(s: LeagueState, date: string): void {
  if (!calendarPolicy()) return;
  playFuturesDay(s, date);
  finishProfileGameDay(s, date);
}

/** Registers `active` as the first team; players who drop off go to the futures squad. */
/** 2.0.64 (the user's request): why one of ours cannot be kept in the futures (2군 전용), or null. */
export function checkFuturesOnly(s: LeagueState, id: PlayerId, on: boolean): string | null {
  const u = s.user;
  const p = s.players[id];
  if (!u || !p || p.teamId !== u.teamId) return __i18n_k("league.season.text.184c07ee");
  if (on && pinnedIds(s).includes(id)) return __i18n_k("league.season.text.abb03c36", { name: eunneun(p.name) });
  return null;
}

/** Keeps one of ours in the futures, or lets the manager call him up again. One on the first team goes down now; the
    manager fills his place (on a roster the general manager runs, it is his to fill). */
export function setFuturesOnly(s: LeagueState, id: PlayerId, on: boolean) {
  const problem = checkFuturesOnly(s, id, on);
  if (problem) throw new Error(problem);
  const u = s.user!;
  const list = (u.futuresOnly ?? []).filter((x) => x !== id && s.players[x]?.teamId === u.teamId);
  if (on) list.push(id);
  if (list.length) u.futuresOnly = list;
  else delete u.futuresOnly;
  const r = s.rosters[u.teamId];
  if (!on || !r?.active.includes(id)) return;
  if (u.entry === 'manual') setActive(s, u.teamId, r.active.filter((x) => x !== id));
  else setActive(s, u.teamId, chooseActive(s, u.teamId));
}

/** 2.0.64: a player just fixed on the lineup card comes up at once when the manager runs the roster (a fixed player
    who cannot play — hurt, away — waits until he can). */
export function keepPinnedUp(s: LeagueState) {
  const u = s.user;
  const r = u && s.rosters[u.teamId];
  if (!u || !r || u.entry === 'manual' || !firstTeamIds(s).includes(u.teamId)) return;
  const ideal = chooseActive(s, u.teamId);
  if (pinnedIds(s).some((id) => ideal.includes(id) && !r.active.includes(id))) setActive(s, u.teamId, ideal);
}

function setActive(s: LeagueState, teamId: TeamId, active: PlayerId[], date = registrationDate(s), ownership?: MajorOwnershipIndex) {
  const problem = majorActiveProblem(s, teamId, active, date, false, ownership);
  if (problem) throw new Error(majorRosterProblemText(problem));
  settleProfileRegistrationDays(s, date);
  noteProfileDemotions(s, teamId, active, date);
  const r = s.rosters[teamId]!;
  const leaving = r.active.filter((id) => !active.includes(id));
  r[farmLevel().rosterKey] = [...r[farmLevel().rosterKey].filter((id) => !active.includes(id)), ...leaving];
  r.third = r.third.filter((id) => !active.includes(id));
  r.active = active;
}

/**
 * From May 1 a development player can be registered (RULES.md §6). AI clubs register the ones who have
 * become as good as the weakest domestic first-team player, while there is room under the limit.
 */
function convertDevelopment(s: LeagueState, teamId: TeamId, date: string) {
  if (majorRosterPolicy(s)) return; // A non-reserve minor contract is not a Japanese development contract.
  if (teamId === s.user?.teamId || (profileRegistration() ? profileDevelopmentProblem(s, teamId, date) !== null : date < `${s.year}-05-01`)) return;
  let room = rosterLimit(s.year) - registeredIds(s, teamId).length;
  if (profileRegistration()) room = Math.min(room, profileSigningRoom(s, teamId, s.year - 1));
  if (room <= 0) return;
  const firstTeam = s.rosters[teamId]!.active.map((id) => s.players[id]!).filter((p) => !isForeign(p));
  if (!firstTeam.length) return;
  const bar = Math.min(...firstTeam.map(currentValue)) - 2;
  const dev = developmentIds(s, teamId)
    .map((id) => s.players[id]!)
    .filter((p) => !isDevForeign(p) && !s.injuries[p.id] && currentValue(p) >= bar)
    .sort((a, b) => currentValue(b) - currentValue(a));
  for (const p of dev) {
    if (room-- <= 0) break;
    if (profileRegistration()) {
      if (profileDevelopmentProblem(s, teamId, date)) break;
      promoteProfileDevelopment(s, p);
    } else registerDevelopment(p);
  }
  // 2.0.37: a development foreign player takes a foreign slot, not a place under the limit (devforeign.ts).
  devForeignSeason(s, teamId, bar, date);
}

/** 육성선수 → 소속선수: the same salary on a regular contract. */
export function registerDevelopment(p: Player) {
  if (p.contract) p.contract.kind = isForeign(p) ? 'foreign' : 'standard';
}

function lineOf(s: LeagueState, id: PlayerId, teamId: TeamId): SeasonLine {
  return (s.lines[id] ??= { teamId, days: 0, lost: 0, bat: null, pit: null });
}

/** First-team registered days: every calendar day on the active roster (or the injured list) counts. */
function countDays(s: LeagueState, date: string) {
  const from = s.countedThrough ?? addDays(date, -1);
  const days = daysBetween(from, date);
  if (days <= 0) return;
  // 2.0.64 (gamelog.ts): the days go to his club's part too once he has played for two.
  const registration = profileRegistration();
  const activityBlocked = profileActivityCheck(s);
  const counted = registration || majorRosterPolicy(s) ? new Set<PlayerId>() : undefined;
  const add = (id: PlayerId, teamId: TeamId, active = false) => {
    if (activityBlocked(id)) return;
    if (counted?.has(id)) return;
    counted?.add(id);
    const line = lineOf(s, id, teamId);
    // The earlier club's part is his line so far: begun before today's days are added.
    const part = partFor(line, teamId);
    line.days += days;
    if (counted && (active || s.rosters[teamId]?.active.includes(id))) {
      line.registeredDays = (line.registeredDays ?? 0) + days;
      if (part) part.registeredDays = (part.registeredDays ?? 0) + days;
    }
    if (part) part.days += days;
  };
  const clubs = firstTeamIds(s);
  for (const teamId of clubs) for (const id of s.rosters[teamId]!.active) add(id, teamId, true);
  for (const [id, inj] of Object.entries(s.injuries)) if (inj.onList && s.players[id]?.teamId && (!registration || rules().injuredList?.countsAsRegistered)) add(id, s.players[id]!.teamId!);
  for (const id of Object.keys(s.away)) if (s.players[id]?.teamId) add(id, s.players[id]!.teamId!);
  const credit = leagueProfile().contracts?.fa.injuryCredit;
  if (credit) for (const [id, injury] of Object.entries(s.injuries)) {
    const p = s.players[id];
    if (!p?.teamId || s.rosters[p.teamId]?.active.includes(id) || !clubs.includes(p.teamId) || activityBlocked(id)) continue;
    const previous = p.career.filter((row) => row.year === s.year - 1 && !row.level).reduce((sum, row) => sum + (row.registeredDays ?? row.days), 0);
    if (previous < credit.previousYearDays) continue;
    const start = [addDays(from, 1), addDays(injury.until, -injury.days), `${s.year}-${credit.start}`].sort().at(-1)!;
    const end = [date, addDays(injury.until, -1), `${s.year}-${credit.end}`].sort()[0]!;
    if (end < start) continue;
    const line = lineOf(s, id, p.teamId);
    line.injuryCreditDays = Math.min(credit.maximumDays, (line.injuryCreditDays ?? 0) + daysBetween(start, end) + 1);
  }
  const farm = s[farmLevel().seasonKey];
  if (farm) for (const t of s.teams) for (const id of s.rosters[t.id]?.third ?? []) if (!activityBlocked(id)) farm.training[id] = (farm.training[id] ?? 0) + days;
  s.countedThrough = date;
}

/** Settle the old roster through yesterday before a manual or automatic registration change. */
export function settleProfileRegistrationDays(s: LeagueState, effectiveDate: string): void {
  if ((!profileRegistration() && !majorRosterPolicy(s)) || s.phase !== 'regular' || !s.schedule.length || effectiveDate <= s.schedule[0]!.date) return;
  countDays(s, addDays(effectiveDate, -1));
}

/** Adds a box score to season lines (`lines`; null records only pitcher rest) and updates rest days. */
export function addSplits(into: { split?: Splits }, from: Splits) {
  into.split ??= { L: emptySplit(), R: emptySplit() };
  addInto(into.split.L, from.L);
  addInto(into.split.R, from.R);
  if (from.S) addInto((into.split.S ??= emptySplit()), from.S);
  if (from.X) addSituations((into.split.X ??= {}), from.X);
}

/** Adds a box score to the lines (the season's unless given) and to the pitchers' arm use. */
export function record(s: LeagueState, box: TeamBox, date: string, lines: Record<PlayerId, SeasonLine> | null = s.lines) {
  const lineOf = (id: PlayerId, teamId: TeamId) => (lines ? (lines[id] ??= { teamId, days: 0, lost: 0, bat: null, pit: null }) : null);
  for (const b of box.batting) {
    const line = lineOf(b.id, box.teamId);
    if (!line) continue;
    const bat = (line.bat ??= emptyBat());
    const { id: _id, pos: _pos, split, sub, bip, fld, spray, hrSeq: _hrSeq, ...counts } = b;
    addInto(bat, counts);
    if (bip) addBatted((bat.bip ??= emptyBatted()), bip);
    if (fld) addField((bat.fld ??= emptyField()), fld);
    if (split && lines === s.lines) addSplits(bat, split);
    if (spray && lines === s.lines) (bat.spray ??= []).push(...spray);
    // Games at a position are the starts there (1.7.0: a substitute's inning or two does not count).
    if (lines === s.lines && !sub) (bat.posG ??= {})[b.pos] = (bat.posG[b.pos] ?? 0) + 1;
    // 1.7.0: a pinch runner or a late glove played in the game too.
    if (b.pa > 0 || sub) bat.g++;
  }
  for (const p of box.pitching) {
    const line = lineOf(p.id, box.teamId);
    if (line) {
      const pit = (line.pit ??= emptyPit());
      const { id: _id, split, bip, ...counts } = p;
      addInto(pit, counts);
      if (bip) addBatted((pit.bip ??= emptyBatted()), bip);
      if (split && lines === s.lines) addSplits(pit, split);
      pit.g++;
    }
    const arm = s.arms[p.id];
    const consecutive = arm && daysBetween(arm.lastDate, date) === 1 ? arm.streak + 1 : 1;
    s.arms[p.id] = { lastDate: date, lastPitches: p.pitches, streak: consecutive };
  }
  if (box.vs && lines === s.lines) addMeetings(s, box.vs);
}

/** Clear expired records using the original recovery date, without drawing a new duration. */
function recoverInjuries(s: LeagueState, date: string): Set<TeamId> {
  const back = new Set<TeamId>();
  for (const [id, inj] of Object.entries(s.injuries))
    if (inj.until <= date) {
      delete s.injuries[id];
      const p = s.players[id];
      if (inj.onList && p?.teamId) back.add(p.teamId);
    }
  return back;
}

/** Injured players leave the first team; recovered ones come back when they are better than the weakest. */
function maintainRosters(s: LeagueState, date: string, reshuffle: boolean, stableOwnership?: MajorOwnershipIndex) {
  // A first-team player back from the injured list or the national team is recalled at once.
  const back = recoverInjuries(s, date);
  for (const [id, until] of Object.entries(s.away))
    if (until < date) {
      delete s.away[id];
      const p = s.players[id];
      if (p?.teamId) back.add(p.teamId);
    }
  const manual = s.user?.entry === 'manual' ? s.user.teamId : null;
  // Called after any end-of-day waiver transfers. This batch changes registration, not ownership.
  let ownership = stableOwnership;
  const getOwnership = () => ownership ??= createMajorOwnershipIndex(s);
  for (const teamId of firstTeamIds(s)) {
    const r = s.rosters[teamId]!;
    const major = majorRosterLimits(s, date);
    const resize = !!major && r.active.length !== major.active;
    const hurt = r.active.some((id) => offRoster(s, id)) || back.has(teamId);
    if (teamId === manual) {
      // The general manager's roster stands; only players who cannot play are replaced — and (2.0.41) a first team
      // left short by a 문책성 2군행 (discipline.ts) is filled back to the minimum.
      if (hurt || r.active.length < (major?.minimum ?? Math.min(firstTeamSize(s, teamId), MIN_FIRST_TEAM))) {
        getOwnership();
        const ideal = chooseActive(s, teamId, ownership ? { ownership } : undefined);
        manualReplacements(s, (candidates) => ideal.find((id) => candidates.includes(id)) ?? candidates[0], ownership);
      }
      continue;
    }
    if (reshuffle) convertDevelopment(s, teamId, date);
    if (hurt || reshuffle || resize) {
      getOwnership();
      setActive(s, teamId, chooseActive(s, teamId, profileRegistration() || major ? { date, ...(ownership ? { ownership } : {}) } : undefined), date, ownership);
    }
  }
  if (reshuffle) for (const t of s.teams) if (s.rosters[t.id] && t.id !== manual) assignSquads(s, t.id);
}

/** A day-to-day knock can leave an otherwise legal active roster without nine available hitters.
 * CPU clubs may recall only healthy players already on their reserve list; manual lists stand.
 * Reject an impossible selection before committing roster, calendar or match cursors. */
function prepareMajorGameRoster(s: LeagueState, teamId: TeamId, date: string, getOwnership?: () => MajorOwnershipIndex | undefined): void {
  if (!majorRosterPolicy(s)) return;
  const readyToday = (id: PlayerId) => available(s, id) && (!farmLevel().emergencyRegisteredPitcher || !pitchedProfileFarmToday(s, id, date));
  const playable = (ids: PlayerId[]) => {
    const gameIds = ids.filter(id => !farmLevel().emergencyRegisteredPitcher || !pitchedProfileFarmToday(s, id, date));
    const ready = gameIds.map(id => s.players[id]!).filter(p => available(s, p.id));
    // A healthy reliever cannot start while every member of the selected rotation is hurt.
    const rotation = rotationFor(s, gameIds, managerLean(s, teamId).prefer, cardFor(s, { teamId })?.rotation);
    return rotation.some(p => available(s, p.id)) && ready.filter(p => !isPitcher(p) || p.twoWay).length >= 9;
  };
  const active = s.rosters[teamId]!.active;
  const registrationMinimum = majorRosterLimits(s, date)!.minimum;
  const minimum = s.profileCash && !s.profileHistory && s.phase === 'regular' ? registrationMinimum : 0;
  if (active.length >= minimum && playable(active)) return;
  const ownership = getOwnership?.();
  if (!(s.user?.teamId === teamId && s.user.entry === 'manual')) {
    const eligibleToday = (id: PlayerId) => readyToday(id) && majorRegistrationAvailable(s, teamId, id, date);
    const healthy = majorReserveIds(s, teamId)!.filter(eligibleToday);
    const pickRoster = (state: LeagueState, healthyIds: PlayerId[]) => {
      // This local draft replaces only reserve registration. Player ownership is identical.
      const indexed = state === s ? ownership : ownership && state.players === ownership.players ? { ...ownership, state } : undefined;
      const ideal = chooseActive(state, teamId, { from: healthyIds, date, ownership: indexed });
      if (ideal.length >= registrationMinimum || !playable(ideal)) return ideal;
      // A day-to-day injury keeps its active registration. Fill the legal headcount
      // while keeping the healthy lineup and rotation selected above.
      const maximumPitchers = majorRosterLimits(state, date)!.pitchers;
      let pitchers = ideal.filter(id => isPitcher(state.players[id]!)).length;
      for (const id of chooseActive(state, teamId, { date, ownership: indexed })) {
        if (ideal.length >= registrationMinimum) break;
        if (ideal.includes(id)) continue;
        const pitcher = isPitcher(state.players[id]!);
        if (pitcher && pitchers >= maximumPitchers) continue;
        ideal.push(id);
        if (pitcher) pitchers++;
      }
      return ideal;
    };
    const ideal = pickRoster(s, healthy);
    if (!majorActiveProblem(s, teamId, ideal, date, true, ownership) && playable(ideal)) {
      setActive(s, teamId, ideal, date, ownership);
      return;
    }
    const plan = planProfileGameReserve(s, teamId, date, healthy, eligibleToday);
    if (plan.additions.length) {
      const extra = plan.additions.map(({ player }) => player.id), designated = new Set(plan.designations.map(p => p.id));
      const draft = { ...s, majorRoster: { ...s.majorRoster!, reserve: {
        ...s.majorRoster!.reserve, [teamId]: [...majorReserveIds(s, teamId)!.filter(id => !designated.has(id)), ...extra],
      } } };
      const next = pickRoster(draft, [...healthy.filter(id => !designated.has(id)), ...extra]);
      if (!majorActiveProblem(draft, teamId, next, date, true, ownership && { ...ownership, state: draft }) && playable(next)) {
        commitProfileGameReserve(s, teamId, date, plan);
        setActive(s, teamId, next, date, ownership);
        return;
      }
    }
  }
  throw Object.assign(new Error(majorRosterProblemText({ kind: 'unavailable' })), { teamId, date });
}

function gameRng(s: LeagueState, id: string) {
  return rng(`${s.seed}|game|${id}`);
}

export function playGame(s: LeagueState, homeId: TeamId, awayId: TeamId, id: string, date: string, maxInnings: number | null, log?: PlayEvent[], rain?: { inning: number; top: boolean } | null, decisive = false, homeTieClinches = false): GameOut | null {
  // A failed input must not advance the starter rotation before the user fixes the roster.
  const draft = majorRosterPolicy(s) ? { ...s, rotation: { ...s.rotation } } : s;
  const { home: home0, away: away0 } = matchInputs(draft, date, { teamId: homeId }, { teamId: awayId });
  if (!home0 || !away0) return null;
  if (draft !== s) s.rotation = draft.rotation;
  // 2.0.22: a side that came from another city for this series plays its first game tired (travel.ts).
  const trip = travelCost(s, id, homeId, awayId);
  const home = tired(home0, trip.home),
    away = tired(away0, trip.away);
  const park = s.teams.find((t) => t.id === homeId)?.stadium.park ?? parkFactor(homeId);
  // 1.9.9: the board's game rules (board.ts), the 승부치기 in the regular season only.
  const resolved = gameRules(profileGameContext(s, { year: s.year, homeId, awayId, phase: s.phase === 'postseason' ? 'postseason' : 'regular', legacyMaxInnings: maxInnings, decisive }));
  const three = resolved.threeBatterMinimum === true || boardValue('threeBatter', s.year) === 1;
  // 2.0.1: the batted-ball stream, apart from the game's so the plays stay as they were drawn.
  const balls = rng(`${s.seed}|balls|${id}`);
  // 2.0.2: the home park's fences (layout.ts).
  const host = s.teams.find((t) => t.id === homeId);
  const layout = host ? layoutOf(host) : undefined;
  // 2.0.17: the umpires (no ABS or challenges) let a catcher's framing count.
  const framing = framingWeight(s.year);
  // 2.0.70: the official ball (ball.ts).
  const ball = ballShift(s, date);
  const input: GameIn = { gameId: id, home, away, maxInnings, park, balls, rules: resolved, ...(homeTieClinches ? { homeTieClinches: true } : {}), ...(layout ? { layout } : {}), ...(three ? { threeBatter: true } : {}), ...(framing ? { framing } : {}), ...(ball ? { ball } : {}) };
  if (!rain) return simulateGame(input, gameRng(s, id), log);
  // 2.0.59: rain during the game (weather.ts). The game is drawn whole, then what the rain makes of it; a game called
  // with its score standing is drawn again to that point (the same draws, so the same game up to there).
  const fresh = (): GameIn => ({ ...(structuredClone({ ...input, balls: undefined }) as GameIn), balls: rng(`${s.seed}|balls|${id}`) });
  const wholeLog: PlayEvent[] | undefined = log && [];
  const whole = simulateGame(fresh(), gameRng(s, id), wholeLog);
  const ruling = callRuling(whole.away.lineScore, whole.home.lineScore, rain);
  if (!ruling || ruling.kind !== 'final') {
    if (log) log.push(...wholeLog!);
    return ruling ? { ...whole, called: ruling } : whole;
  }
  return { ...simulateGame({ ...fresh(), stopAfter: { inning: ruling.inning, top: ruling.top } }, gameRng(s, id), log), called: ruling };
}

/** The next civil date for the one-day MLB action; other profiles keep their game-day flow. */
export function nextProfilePlayDate(s: LeagueState): string | null {
  const target = exhibitionDate(s) ?? s.schedule[s.next]?.date ?? null;
  const calendar = s.profileCalendar;
  if (s.league !== 'mlb' || s.phase !== 'regular' || !calendar || !target) return target;
  const date = calendar.closedThrough && calendar.closedThrough >= calendar.date ? addDays(calendar.closedThrough, 1) : calendar.date;
  return date < target ? date : target;
}

/** Plays one civil date without batching rest days into the next MLB game date. */
export function playCalendarDay(s: LeagueState): boolean {
  return withMajorOwnershipScope(s, () => playCalendarDayInScope(s));
}

function playCalendarDayInScope(s: LeagueState): boolean {
  if (s.league !== 'mlb' || s.phase !== 'regular' || s.pending || s.next >= s.schedule.length) return playDay(s);
  const target = exhibitionDate(s) ?? s.schedule[s.next]!.date, calendar = s.profileCalendar;
  if (!calendar) return playDay(s);
  const date = nextProfilePlayDate(s)!;
  if (date >= target) return playDay(s);
  // The one-day UI action advances one civil day, including AAA-only/rest dates.
  // This is exactly the idle-day callback in beginProfileSeasonDay, followed by
  // the same financial/waiver close. Whole-season runners may still batch it.
  if (!beginProfileGameDay(s, date)) return false;
  finishDeadline(s,date);
  if (s.schedule[0] && date >= s.schedule[0].date) countDays(s, date);
  playFuturesDay(s, date);
  finishProfileGameDay(s, date);
  return true;
}

export function playDay(s: LeagueState): boolean {
  return withMajorOwnershipScope(s, () => playDayInScope(s));
}

function playDayInScope(s: LeagueState): boolean {
  if (s.phase !== 'regular' || s.next >= s.schedule.length) return false;
  // The game waits while the user has something to decide (an in-season decision, V0.12).
  if (s.pending) return false;
  // 2.0.42: a tournament just over waits for the general manager's word on watching it (national.ts).
  if (takeNationalWatch(s)) return false;
  // 2.0.30: the spring games come first, a date at a time (exhibition.ts).
  const springDate = exhibitionDate(s);
  if (springDate) {
    if (!beginProfileSeasonDay(s, springDate)) return false;
    const played = playExhibitionDay(s, (box, day, lines) => record(s, box, day, lines));
    finishProfileSeasonDay(s, springDate);
    return played || s.next < s.schedule.length;
  }
  const date = s.schedule[s.next]!.date;
  skippedDeadlineDates(s,date);
  observeClubInsurance(s,date);
  if (!beginProfileSeasonDay(s, date)) return false;
  finishDeadline(s,date);
  const majorDay = !!majorRosterPolicy(s);
  // Healthy unchanged rosters do not need an ownership scan. Build once if a repair is needed.
  let preflightIndex: MajorOwnershipIndex | undefined;
  const preflightOwnership = () => preflightIndex ??= createMajorOwnershipIndex(s);
  if (majorDay) for (const teamId of recoverInjuries(s, date)) {
    // Preserve the existing CPU recall on recovery; the user's manual list still stands.
    if (!(s.user?.teamId === teamId && s.user.entry === 'manual') && firstTeamIds(s).includes(teamId)) {
      setActive(s, teamId, chooseActive(s, teamId, { date, ownership: preflightOwnership() }), date, preflightOwnership());
    }
  }
  // Check every club still playing today before daily events; a manual correction can retry
  // without any games or day-level effects having run. Recheck below after new daily injuries.
  if (majorDay) for (let i = s.next; i < s.schedule.length && s.schedule[i]!.date === date; i++) {
    prepareMajorGameRoster(s, s.schedule[i]!.home, date, preflightOwnership);
    prepareMajorGameRoster(s, s.schedule[i]!.away, date, preflightOwnership);
  }
  const day = majorDay ? s.schedule.findIndex(g => g.date === date) : s.next;
  const preparedKey = `regular-day:${date}`;
  if (!majorDay || !s.profileCalendar?.completed.includes(preparedKey)) {
    // A national team named today may need the user's word on his players first (V0.12): the day waits.
    if (nationalTeamCalls(s, date)) return false;
    countDays(s, date);
    // The user's players back from training abroad, and what happened off the field today (V0.10).
    finishTrips(s, date);
    lifeDay(s, date);
    // 2.0.36: what goes round on social media (viral.ts).
    viralDay(s, date);
    // Our former-player manager and coaches (1.4.0).
    alumniDay(s, date);
    // 2.0.6: twins on the first team together, a manager's struggling son.
    familyDay(s, date);
    // Now and then something worse (V0.12): the club answers before the next day.
    scandalDay(s, date);
    // 2.0.36: 문책성 2군행 (discipline.ts).
    disciplineDay(s, date);
    // 2.0.36: the dugout's and the front office's own trouble (stafftrouble.ts).
    staffTroubleDay(s, date);
    // Scenario 재기 (1.6.0): the owner calls.
    meddleDay(s, date);
    // 2.0.41: a broker's offer, or an old deal coming out (broker.ts).
    brokerDay(s, date);
    returnFromService(s, date);
    nationalTeamAway(s, date);
    nationalTeamBack(s, date);
    if (!calendarPolicy()) processWaivers(s, date);
    marketEvents(s, date);
    // 2.0.18: stand-ins for foreign players out six weeks or more (tempforeign.ts).
    tempForeignDay(s, date);
    // 2.0.59: a typhoon through our city (weather.ts).
    typhoonDay(s, date);
    // The All-Star voting and game (1.2.0), the draft combine (1.3.0).
    allStarDay(s, date);
    combineDay(s, date, () => applyCombine(s.seed, s.year, draftClass(s.seed, s.year, s.unified)));
    // 1.7.0: the draft class in the papers (draftlog.ts).
    draftWatchDay(s, date);
    // 1.7.0: foreigners in their first season who fail to adapt (adapt.ts).
    adaptDay(s, date);
    // 1.7.0: now and then a silly injury off the field (freak.ts).
    freakDay(s, date);
    // The first game day of a month: last month's story.
    if (day > 0 && s.schedule[day - 1]!.date.slice(5, 7) !== date.slice(5, 7)) {
      monthNews(s, date);
      // 2.0.66 (the user's request): the coaches' month on our futures and reserve players (farmreport.ts).
      farmMonth(s, s.schedule[day - 1]!.date.slice(0, 7), date);
      // 2.0.70 (the user's request): the KBO's June test of the official ball (ball.ts).
      ballTest(s, date);
    }
    if (majorDay) s.profileCalendar!.completed.push(preparedKey);
  }
  // Daily events may trade, sign or release players; never reuse the preflight ownership here.
  let gameIndex: MajorOwnershipIndex | undefined;
  const gameOwnership = () => gameIndex ??= createMajorOwnershipIndex(s);
  while (s.next < s.schedule.length && s.schedule[s.next]!.date === date) {
    const g = s.schedule[s.next]!;
    if (majorDay) {
      prepareMajorGameRoster(s, g.home, date, gameOwnership);
      prepareMajorGameRoster(s, g.away, date, gameOwnership);
    }
    // 2.0.59: rain, a heat wave or snow calls it off: it goes to the end of the season (weather.ts).
    const sky = isTiebreaker(g.id) ? null : weatherFor(s, g);
    if (sky) {
      postpone(s, sky, date);
      continue;
    }
    if (s.league === 'mlb') { noteProfileBoardOpeningRoster(s, g.home, date); noteProfileBoardOpeningRoster(s, g.away, date); }
    // 2.0.59: a suspended game finished today, before the day's game: the whole of it was drawn on its first day.
    const kept = isResumed(g.id) ? s.suspendedGames?.[g.id] : undefined;
    if (kept) delete s.suspendedGames![g.id];
    const log: PlayEvent[] | undefined = kept ? kept.log : isUserGame(s, g.home, g.away) ? [] : undefined;
    // 1.9.5: a tiebreaker is played until it is decided; a league that plays history stops at its year's limit.
    const limit = isTiebreaker(g.id) ? null : s.historical || boardValue('extras', s.year) !== undefined ? rulesFor(s.year).extraInnings : ENGINE.maxInnings;
    const out = kept ? { ...kept.out, called: undefined } : playGame(s, g.home, g.away, g.id, date, limit, log, isTiebreaker(g.id) ? null : rainDuring(s, g));
    // 2.0.59: rain before five innings — no game, played again; a suspended game — finished another day.
    if (out?.called?.kind === 'noGame') {
      postpone(s, 'rain', date, out.called.inning);
      continue;
    }
    if (out?.called?.kind === 'suspended') {
      suspend(s, out, log, date);
      continue;
    }
    if (!out && majorDay) throw new Error(majorRosterProblemText({ kind: 'unavailable' }));
    s.next++;
    if (!out) continue;
    if (out.called) calledGameNote(s, out, g, date);
    // 2.0.64 (gamelog.ts): a player new at a club starts his part there; then the game row and the month.
    notePart(s.lines, out.home);
    notePart(s.lines, out.away);
    record(s, out.home, date);
    record(s, out.away, date);
    recordObservations(out,date,s.lines);
    logGame(s.lines, out.home, date, g.away, true);
    logGame(s.lines, out.away, date, g.home, false);
    // 2.0.15: home and road, and the ballpark.
    recordVenues(s.lines, out.home, true, g.home);
    recordVenues(s.lines, out.away, false, g.home);
    serveSuspensions(s, g.home);
    serveSuspensions(s, g.away);
    const att = attendance(s, { id: g.id, date, home: g.home, away: g.away });
    recordGate(s, g.home, att);
    recordProfileRegularGameCash(s, { id:g.id,home:g.home,date }, att);
    s.scores.push({ id: g.id, date, home: g.home, away: g.away, hs: out.home.runs, as: out.away.runs, att, ...(out.called ? { called: out.called.inning } : {}), ...(kept ? { from: kept.from } : {}) });
    // 2.0.6: relatives on the two sides.
    familyGame(s, out.home, out.away, date);
    // 2.0.7: perfect games, no-hitters, cycles, home runs in a row.
    featsGame(s, out, date);
    // 2.0.25: a hit batter, a pitch thrown back, the benches clearing (brawl.ts).
    brawlGame(s, out, g.id, date);
    // 2.0.28: arguing a call, now and then an ejection (protests.ts).
    protestGame(s, out, g.id, date);
    const box = compactBox(out, g.id, date, att, kept?.from);
    keepBox(s, box, log);
    if (log) {
      gameMoments(s, box);
      gameNews(s, box, log);
      milestoneNews(s, date, [...out.home.batting, ...out.home.pitching, ...out.away.batting, ...out.away.pitching].map((x) => x.id));
    }
    const r = rng(`${s.seed}|injury|${g.id}`);
    rollInjuries(s, out.home, date, r, (id, teamId) => lineOf(s, id, teamId));
    rollInjuries(s, out.away, date, r, (id, teamId) => lineOf(s, id, teamId));
  }
  // 1.7.0: our captain's meeting in a slump and his moment of the month (captains.ts).
  checkClubEvent(s,date);
  captainDay(s, date, day > 0 && s.schedule[day - 1]!.date.slice(5, 7) !== date.slice(5, 7));
  // 2.0.36: rival players (rivals.ts).
  rivalDay(s, date);
  playFuturesDay(s, date);
  observeClubInsurance(s,date);
  const closedOwnership = finishProfileGameDay(s, date, gameOwnership());
  // Every ten game days the manager looks at the whole roster again; otherwise only injuries force moves.
  maintainRosters(s, date, day > 0 && Math.floor(s.next / (firstTeamIds(s).length / 2)) % 10 === 0, closedOwnership);
  // 1.9.0: who may play in the postseason, once the registration deadlines have passed (postentry.ts).
  noteEligibility(s);
  // 1.9.5: a tie for first or for the last postseason place is played off the next day (tiebreak.ts).
  if (s.next >= s.schedule.length) addTiebreaker(s);
  prepareUpcomingDeadline(s);
  return s.next < s.schedule.length;
}

/** AI clubs' own moves: a round of trades in mid-June, foreign replacements in July. */
function marketEvents(s: LeagueState, date: string) {
  const once = (key: string, from: string, run: () => void) => {
    const id = `${s.year}-${key}`;
    if (date < `${s.year}-${from}` || s.marketDone?.includes(id)) return;
    (s.marketDone ??= []).push(id);
    run();
  };
  once('trades', '06-15', () => aiTrades(s, rng(`${s.seed}|ai-trades|${s.year}`)));
  // 1.6.0: contenders buy from rebuilding clubs before the deadline (strategy.ts).
  once('deadline', '07-22', () => aiDeadlineDeals(s, rng(`${s.seed}|ai-deadline|${s.year}`)));
  once('foreign', '07-01', () => aiForeignChanges(s, date, rng(`${s.seed}|ai-foreign|${s.year}`)));
  // 2.0.28: the clubs come to us with trades (offers.ts).
  for (const d of OFFERS.dates) once(`offers-${d}`, d, () => aiOffers(s, date, rng(`${s.seed}|offers|${s.year}|${d}`)));
}

/** An in-season national team leaves its clubs on its date; clubs call up replacements (maintainRosters). */
function nationalTeamAway(s: LeagueState, date: string) {
  if (nationalTeamLeaves(s, date)) maintainRosters(s, date, false);
}

/** Soldiers discharged during the season rejoin their club's futures roster. */
function returnFromService(s: LeagueState, date: string) {
  if (!rules().military) return;
  for (const p of Object.values(s.players)) {
    if (p.status === 'military' && p.service.returnsOn && p.service.returnsOn <= date) {
      p.status = 'active';
      p.service.military = 'served';
      delete p.service.route;
      delete p.service.returnsOn;
      if (p.teamId) s.rosters[p.teamId]![farmLevel().rosterKey].push(p.id);
    }
  }
}

export function playRegularSeason(s: LeagueState) {
  while (playDay(s));
}

export const currentStandings = (s: LeagueState) => profileStandings(s);

