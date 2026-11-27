import { leagueProfile, profileOf, type LeagueId } from '../rules/profile';
import { farmLevel } from './farm';
/* The league before the player arrives. KBO has had ten clubs since 2015, so the simulated history
   starts there: a quick 20-year bootstrap (development and turnover only, no games) builds the 2015
   rosters, then 2015–2025 are played in full. Records therefore start in 2015; earlier careers exist
   only as ability, service time and salary. Club results before 2026 are fictional. */
import { era, leagueId, setEra, startYear } from './era';
import { rng } from '../draftroom';
import { SIM_VERSION } from '../core/version';
import { learnWinter } from './newpitch';
import { twoWayWinter } from './twoway';
import type { Player } from '../model/types';
import { existingTeams } from './clubs';
import { LEGACY_ERA, LEGACY_START, legacyTeams } from './legacy1982';
import { estimatedSalary, freeAgentContract, renewSalary, salaryIn } from './contracts';
import { closeMarket, faDate, openMarket, playRound, settlePeriodOptions } from './fa';
import { creditProfileVirtualService, fillProfileHistoryVacancies, finishRecordedProfileHistoryWinter, prepareProfileHistoryRosters } from './profile-major-history';
import { closeProfileFastHistoryYear, prepareProfileFastHistoryYearEnd, requireProfileFastHistoryWinter } from './profile-fast-finance';
import { FA } from './tuning';
import { closeSeason, developPlayer, enforceLimits, enlist, leaveLeague, refreshForeigners, retirementChance, runOffseason, runWholeDraft, setSalary } from './offseason';
import { applyInternational } from './national';
import { playPostseason } from './postseason';
import { currentValue, isForeign } from './players';
import { balanceDepth, changePosition, positionMove } from './positions';
import { driftPotential } from './scouting';
import { playRegularSeason, startSeason } from './season';
import { emptyRoster, orgPlayers, type LeagueState } from './state';
import { applyRealHistory } from './real-history';
import { openProfileActualCash } from './profile-cash-state';
import { beginProfileGameDay } from './profile-game-calendar';

/** The usual calendar; a game started earlier (era.ts) moves both by its shift. */
export const HISTORY_START = 2015;
export const GAME_START = 2026;
const BOOTSTRAP_YEARS = 20;
const historyStart = () => HISTORY_START + era();

function emptyState(seed: string, legacy = false): LeagueState {
  // A game started earlier (era.ts) still has the ten clubs of today from its history's first season: the clubs
  // that joined later in reality (키움, NC, KT) are there from the start of the fictional history. 1.9.5: the 1982
  // legacy start has the six clubs of 1982 under their names then; the others are founded in their years (legacy.ts).
  const teams = legacy
    ? legacyTeams(LEGACY_START)
    : existingTeams().map((t) => (t.firstTeamFrom != null && t.firstTeamFrom > historyStart() ? { ...t, firstTeamFrom: historyStart(), founded: Math.min(t.founded, historyStart() - 2) } : t));
  return {
    sim: SIM_VERSION,
    seed,
    ...(leagueId() !== 'kbo' ? { league: leagueId(), leagueVersion: leagueProfile().version } : {}),
    ...(era() ? { era: era() } : {}),
    // 1.9.7: with its state from the start, so the first opening is on the league's timeline.
    ...(legacy ? { historical: true, legacy: { clubs: [] } } : {}),
    year: (legacy ? LEGACY_START : historyStart()) - BOOTSTRAP_YEARS,
    phase: 'offseason',
    teams,
    players: {},
    rosters: Object.fromEntries(teams.map((t) => [t.id, emptyRoster()])),
    schedule: [],
    next: 0,
    scores: [],
    lines: {},
    arms: {},
    rotation: {},
    injuries: {},
    away: {},
    countedThrough: null,
    postseason: [],
    history: [],
    international: [],
    user: null,
    pending: null,
    offseason: null,
    futures: null,
  };
}

const orgOf = orgPlayers;

/** Shared initialization fixture; it creates no players, games or inferred registration days. */
export const createHistoryState = (seed: string): LeagueState => emptyState(seed);

/** One season without games: the best 28 of each club are credited first-team time. */
export type BootstrapSeasonObserver = (year:number,clubId:string,rankedPlayerIds:readonly string[])=>void;
function virtualSeason(s: LeagueState,observe?:BootstrapSeasonObserver) {
  for (const t of s.teams) {
    const org = orgOf(s, t.id).sort((a, b) => currentValue(b) - currentValue(a));
    // Read-only identity snapshot for a separate league's service ledger. Never changes the source simulation.
    observe?.(s.year,t.id,org.map(p=>p.id));
    if (profileOf(s.league ?? 'kbo').serviceArbitration) {
      creditProfileVirtualService(s, s.year, t.id, org);
      continue;
    }
    org.forEach((p, i) => {
      if (i < 20) p.service.creditedSeasons++;
      else if (i < 30) p.service.carriedDays += 70;
      if (p.service.carriedDays >= 145) {
        p.service.carriedDays -= 145;
        p.service.creditedSeasons++;
      }
    });
  }
}

function fastOffseason(s: LeagueState) {
  const year = s.year,
    next = year + 1;
  if (profileOf(s.league ?? 'kbo').serviceArbitration) prepareProfileFastHistoryYearEnd(s);
  applyInternational(s, year);
  // 2.0.8: other clubs' young arms now and then learn a pitch.
  learnWinter(s, year);
  // 2.0.12: the other side grows or fades; other clubs' two-way and turned-around players.
  twoWayWinter(s, year);
  for (const p of Object.values(s.players)) {
    if (p.status !== 'active' && p.status !== 'military') continue;
    if (p.proSince > year) continue;
    driftPotential(p, year, rng(`${s.seed}|potential|${year}|${p.id}`));
    developPlayer(p, year, 0, rng(`${s.seed}|develop|${year}|${p.id}`));
    // Down the defensive spectrum as the glove and legs go (V0.12).
    const to = positionMove(p);
    if (to) changePosition(p, to);
  }
  const r = rng(`${s.seed}|bootstrap|${year}`);
  for (const p of Object.values(s.players)) {
    if (p.status === 'military' && p.service.returnsOn && Number(p.service.returnsOn.slice(0, 4)) <= next) {
      p.status = 'active';
      p.service.military = 'served';
      delete p.service.route;
      delete p.service.returnsOn;
      if (p.teamId) s.rosters[p.teamId]![farmLevel().rosterKey].push(p.id);
    }
  }
  for (const p of Object.values(s.players)) {
    if (p.status !== 'active') continue;
    if (r() < retirementChance(p, next, false)) leaveLeague(s, p, 'retired');
    else if (p.service.military === 'pending' && p.teamId) enlist(s, p, next, r);
  }
  if (profileOf(s.league ?? 'kbo').serviceArbitration) {
    runProfileHistoryWinter(s, next);
    for (const t of s.teams) if (s.rosters[t.id]) balanceDepth(orgPlayers(s, t.id).filter((p) => p.status === 'active'));
    s.year = next;
    return;
  }
  const order = s.teams.map((t) => t.id).sort(() => r() - 0.5);
  runWholeDraft(s, year, order);
  enforceLimits(s, next, r);
  for (const t of s.teams) if (s.rosters[t.id]) balanceDepth(orgPlayers(s, t.id).filter((p) => p.status === 'active'));
  s.year = next;
}

/** Fast H1 history only: decisions are simulated on H-date, without inventing games or actual payroll.
 * Financial F-est receipts are owned by the profile finance bridge; B-pay preserves unknown-pay provenance. */
export function runProfileHistoryWinter(s: LeagueState, next: number): void {
  const profile = profileOf(s.league ?? 'kbo');
  if (!profile.serviceArbitration || s.profileHistory?.kind !== 'fast' || next !== s.year + 1) throw new Error('H1 winter requires explicit fast-history context');
  const initialEmpty = requireProfileFastHistoryWinter(s);
  s.majorRoster ??= { reserve: {} };
  for (const team of s.teams) s.majorRoster.reserve[team.id] ??= [];
  const openedOn = `${s.year}-11-09`;
  s.profileCalendar = { year: s.year, date: openedOn, completed: [] };
  s.offseason = { year: s.year, step: 0, draft: null, released: [], done: [] };
  settlePeriodOptions(s, next);
  const market = openMarket(s, next); market.openedOn = openedOn;
  s.offseason.fa = market;
  const recordedStart = s.year === s.profileHistory.throughYear ? `${next}-01-01` : undefined;
  while (!market.closed) {
    const day = FA.rounds[market.round];
    if (day === undefined) throw new Error('Historical market exceeded its original round calendar');
    const date = faDate(market, day);
    if (recordedStart && date >= recordedStart) {
      if (!s.profileCash) {
        openProfileActualCash(s, recordedStart);
        s.profileCalendar.date = recordedStart;
      }
      if (!beginProfileGameDay(s, date)) throw new Error('Historical winter unexpectedly paused');
    } else {
      s.profileCalendar.date = date;
    }
    playRound(s, market, next);
  }
  closeMarket(s, market, next);
  if (recordedStart) {
    if (!s.profileCash) throw new Error('Historical winter did not reach the actual cash start');
    finishRecordedProfileHistoryWinter(s, next);
  } else {
    fillProfileHistoryVacancies(s, s.year);
    if (initialEmpty) closeProfileFastHistoryYear(s, s.year, 'initial-minor-contract-projection');
    prepareProfileHistoryRosters(s, next, s.profileCalendar.date);
  }
  for (const p of Object.values(s.players)) {
    if (p.status !== 'active' || !p.teamId || p.contract?.salaries.some(row => row.season === next)) continue;
    setSalary(p, next, renewSalary(p, next, s), s);
  }
  s.offseason = null;
}

/** Veterans entering the simulated era get salaries (and long deals for established stars) from their grades. */
function bootstrapContracts(s: LeagueState) {
  if (profileOf(s.league ?? 'kbo').serviceArbitration) return; // C1 contracts were issued each H1 winter.
  const r = rng(`${s.seed}|bootstrap-contracts`);
  for (const p of Object.values(s.players)) {
    if (p.status === 'retired' || !p.teamId || isForeign(p)) continue;
    const star = p.service.creditedSeasons >= 8 && p.scouting.current >= 55;
    if (star) {
      p.contract = freeAgentContract(p, p.teamId, s.year - Math.floor(r() * 3));
      p.contract.salaries = p.contract.salaries.map((x) => ({ ...x, amount: estimatedSalary(p, s.year) }));
      p.service.lastFreeAgencyAt = p.service.creditedSeasons - Math.floor(r() * 3);
    } else if (p.contract) {
      p.contract.salaries = [{ season: s.year, amount: Math.max(estimatedSalary(p, s.year), p.contract.salaries.at(-1)?.amount ?? 0) }];
    }
  }
}

export function bootstrap(seed: string, legacy = false, observe?:BootstrapSeasonObserver): LeagueState {
  const s = emptyState(seed, legacy);
  const start = legacy ? LEGACY_START : historyStart();
  if (profileOf(s.league ?? 'kbo').serviceArbitration) s.profileHistory = { kind: 'fast', throughYear: start - 1 };
  while (s.year < start) {
    if (s.year > start - BOOTSTRAP_YEARS) virtualSeason(s,observe);
    fastOffseason(s);
  }
  bootstrapContracts(s);
  refreshForeigners(s, s.year, rng(`${seed}|foreign|bootstrap`));
  if (s.profileHistory) s.profileHistory = { kind: 'simulated', throughYear: startYear() - 1 };
  startSeason(s);
  return s;
}

/** Regular season, postseason, closing the books, offseason, next opening day. */
export function playFullSeason(s: LeagueState) {
  playRegularSeason(s);
  playPostseason(s);
  closeSeason(s);
  runOffseason(s);
  startSeason(s);
}

/** A new league, played through 2025, waiting at 2026 opening day (`shift` years earlier for 「백 투 더 패스트」).
    1.9.5, `historical` (the 1982 legacy start): no fictional history, the league of 1982 waiting at its first opening
    day, its era shift keeping the money in today's terms while the rules follow the KBO's own years. */
export interface CreateLeagueOptions { league?: LeagueId }
export function createLeague(seed: string, onYear?: (year: number) => void, shift = 0, historical = false, observe?:BootstrapSeasonObserver, options: CreateLeagueOptions = {}): LeagueState {
  const profile = profileOf(options.league); // Reject unavailable profiles before generating anything.
  // 1.9.5: the legacy start's shift is its own (the scenario's era, LEGACY_ERA).
  if (shift === LEGACY_ERA) historical = true;
  if (profile.id !== 'kbo' && historical) throw new Error('This historical scenario requires the KBO profile');
  setEra(profile.id !== 'kbo' ? { era: shift, league: profile.id } : historical ? { era: LEGACY_ERA, historical: true } : shift);
  if (historical) {
    const s = bootstrap(seed, true,observe);
    // The clubs history founds later join `s.legacy.clubs` (legacy1982.ts); it also runs the AI clubs' founding steps.
    // 1.9.7: before 1982 there was no KBO draft: the first players came from the amateur and company leagues, with
    // no pick on record (the bootstrap's own drafts are only how the game makes them).
    for (const p of Object.values(s.players)) {
      const o = p.origin;
      if (o.kind !== 'draftClass' || o.draftYear === undefined || o.draftYear >= LEGACY_START) continue;
      o.preLeague = true;
      delete o.overallPick;
      delete o.draftGrade;
      delete o.pickVia;
    }
    if (s.draftLog) s.draftLog = s.draftLog.filter((x) => x.year >= LEGACY_START);
    applyRealHistory(s);
    return s;
  }
  const s = bootstrap(seed,false,observe);
  while (s.year < startYear()) {
    onYear?.(s.year);
    playFullSeason(s);
  }
  if (s.profileHistory) delete s.profileHistory;
  applyRealHistory(s);
  return s;
}

export const activePlayers = (s: LeagueState): Player[] => Object.values(s.players).filter((p) => p.status === 'active' && p.teamId);
