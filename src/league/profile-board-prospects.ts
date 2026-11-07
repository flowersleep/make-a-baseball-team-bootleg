import type { Player } from '../model/types';
import { ppiPicks, type PpiCandidate } from '../content/board/agenda';
import { baseProfileOf } from '../rules/profile';
import { savedProfileBoardValue } from '../rules/profile-board';
import { usRookieEligibility } from '../leagues/us/prospect-ranking';
import { computeAwards } from './awards';
import { currentValue, futureValue, isPitcher } from './players';
import { leagueContext, pitcherWar } from './stats';
import { firstTeamIds, type LeagueState } from './state';
import { profileServiceDays } from './profile-service-contracts';
import { profileBoardState } from './profile-board-state';

export interface ProfileBoardProspects {
  publishedOn: string;
  rows: { playerId: string; teamId: string; rank: number; serviceBefore: number; onOpeningRoster: boolean; openingOn?: string }[];
  /** Actual season award ranks, not invented writer ballots. */
  awards?: PpiCandidate[];
}
type ProspectState = LeagueState & { profileBoardProspects?: Record<number, ProfileBoardProspects> };

function rookieBefore(p: Player, year: number): boolean {
  const rows = p.career.filter(row => !row.level && row.year < year);
  const estimate = p.service.majorContractService?.estimatedBefore;
  // The approved bootstrap proxy covers only the unplayed early history.
  const early = estimate && estimate.year < year ? estimate.serviceDays : 0;
  const active = early + rows.filter(row => !estimate || row.year > estimate.year)
    .reduce((n, row) => n + (row.registeredDays ?? row.days), 0);
  return usRookieEligibility({ atBats: rows.reduce((n, row) => n + (row.bat?.ab ?? 0), 0),
    pitchingOuts: rows.reduce((n, row) => n + (row.pit?.outs ?? 0), 0), activeDays: active }) === 'eligible';
}

/** Freeze the existing public future/current ranking before spring games. No
 * snapshot is added to an ordinary board-off save, and no new RNG is consumed. */
export function snapshotProfileBoardProspects(s: ProspectState): void {
  if (s.league !== 'mlb' || s.profileHistory || s.profileBoardProspects?.[s.year] ||
      !profileBoardState(s)?.on && savedProfileBoardValue(s.board?.changes ?? [], 'ppi', s.year) !== 1) return;
  const service = baseProfileOf('mlb').serviceArbitration!;
  const players = Object.values(s.players);
  const rows = firstTeamIds(s).flatMap(teamId => players.filter(p => p.teamId === teamId && p.status === 'active' && rookieBefore(p, s.year))
    .map(p => ({ p, future: futureValue(p), current: currentValue(p) }))
    .sort((a, b) => b.future - a.future || b.current - a.current || a.p.id.localeCompare(b.p.id, 'en')).slice(0, 3)
    .map(({ p }, index) => ({ playerId: p.id, teamId, rank: index + 1, serviceBefore: profileServiceDays(p, service), onOpeningRoster: false })));
  (s.profileBoardProspects ??= {})[s.year] = { publishedOn: s.profileCalendar?.date ?? `${s.year}-02-01`, rows };
}

/** Called immediately before each club's first actual regular game. A later
 * recall or a loaded save cannot rewrite its opening roster. */
export function noteProfileBoardOpeningRoster(s: ProspectState, teamId: string, date: string): void {
  if (s.league !== 'mlb') return;
  const rows = s.profileBoardProspects?.[s.year]?.rows.filter(row => row.teamId === teamId && !row.openingOn);
  if (!rows?.length) return;
  const active = s.rosters[teamId]?.active ?? [];
  for (const row of rows) { row.openingOn = date; row.onOpeningRoster = active.includes(row.playerId); }
}

/** Reuse the original title/MVP formula and pitching WAR. Only the American
 * rookie qualification differs; the Korean awards and RNG remain untouched. */
export function closeProfileBoardProspects(s: ProspectState): void {
  const snapshot = s.profileBoardProspects?.[s.year];
  if (s.league !== 'mlb' || !snapshot || snapshot.awards) return;
  const summary = s.history.find(h => h.year === s.year);
  if (!summary) throw new Error('Prospect awards need a completed season');
  const profile = baseProfileOf('mlb'), sides = { ...profile.founding?.baseLeagues, ...s.profileAssignments?.leagues };
  const context = leagueContext(summary.totals.bat, summary.totals.pit);
  const all = Object.values(s.players).flatMap(p => {
    const record = p.career.find(row => row.year === s.year && !row.level);
    return record ? [{ p, record }] : [];
  });
  const rankings = new Map<string, { mvp: number; rookie: number | null; pitcher: number | null }>();
  for (const side of new Set(Object.values(sides))) {
    const table = summary.table.filter(row => sides[row.teamId] === side);
    if (!table.length) continue;
    const rows = all.filter(row => sides[row.record.teamId] === side);
    const champion = summary.series.find(series => series.round === 'po' && sides[series.winner] === side)?.winner ?? null;
    const scoped = { ...s, players: Object.fromEntries(rows.map(row => [row.p.id, row.p])) };
    const awards = computeAwards(scoped, s.year, table, champion);
    const score = (row: typeof rows[number]) => row.record.war + (row.record.teamId === table[0]?.teamId ? .5 : 0) +
      (row.record.teamId === champion ? .3 : 0) + awards.titles.filter(title => title.id === row.p.id).length * .2;
    const mvps = [...rows].sort((a, b) => score(b) - score(a));
    const rookies = rows.filter(row => rookieBefore(row.p, s.year)).sort((a, b) => b.record.war - a.record.war);
    const pitchers = rows.filter(row => isPitcher(row.p) && row.record.pit)
      .sort((a, b) => pitcherWar(b.record.pit!, context) - pitcherWar(a.record.pit!, context));
    for (const row of rows) {
      const rookie = rookies.indexOf(row), pitcher = pitchers.indexOf(row);
      rankings.set(row.p.id, { mvp: mvps.indexOf(row) + 1, rookie: rookie < 0 ? null : rookie + 1, pitcher: pitcher < 0 ? null : pitcher + 1 });
    }
  }
  snapshot.awards = snapshot.rows.map(row => {
    const p = s.players[row.playerId], ranks = rankings.get(row.playerId);
    return { playerId: row.playerId, clubId: row.teamId, prospectRank: row.rank, onOpeningRoster: row.onOpeningRoster,
      fullService: !!p && profileServiceDays(p, profile.serviceArbitration!) - row.serviceBefore >= profile.serviceArbitration!.serviceDaysPerYear,
      rookieOfYearRank: ranks?.rookie ?? null, mvpRank: ranks?.mvp ?? null, cyYoungRank: ranks?.pitcher ?? null };
  });
}

export function earnedProfilePpi(s: ProspectState, draftYear: number) {
  if (s.league !== 'mlb' || savedProfileBoardValue(s.board?.changes ?? [], 'ppi', draftYear - 1) !== 1) return [];
  const candidates = ppiPicks(s.profileBoardProspects?.[draftYear - 1]?.awards ?? []);
  const war = (id: string) => s.players[id]?.career.find(row => row.year === draftYear - 1 && !row.level)?.war ?? 0;
  // One entitlement per club, even when its rookies lead more than one award.
  // The approved tie policy uses that season's WAR, then the saved player id.
  candidates.sort((a, b) => war(b.playerId) - war(a.playerId) || a.playerId.localeCompare(b.playerId, 'en'));
  const awarded = new Set<string>();
  return candidates.filter(row => {
    if (awarded.has(row.clubId)) return false;
    awarded.add(row.clubId);
    return true;
  }).sort((a, b) => a.playerId.localeCompare(b.playerId, 'en'));
}
