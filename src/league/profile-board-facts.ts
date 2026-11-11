import type { BoardSide, Cause, Trait } from '../content/board/agenda';
import { profileOf } from '../rules/profile';
import { ageIn, currentValue, futureValue, isForeign, isPitcher } from './players';
import { payroll } from './offseason';
import { firstTeamIds, type LeagueState } from './state';

export interface ProfileBoardClubFacts {
  id: string;
  side: BoardSide;
  market: number;
  revenue: number;
  pay: number;
  rank: number;
  traits: ReadonlySet<Trait>;
}
export interface ProfileBoardFacts {
  clubs: ProfileBoardClubFacts[];
  causes: Partial<Record<Cause, number>>;
}
const bound = (n: number) => Math.max(0, Math.min(1, n));
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** One read-only winter snapshot. Public scouting, actual season records and
 * published club reports determine votes; missing events have cause zero. */
export function profileBoardFacts(s: LeagueState, year: number, ids = firstTeamIds(s, year)): ProfileBoardFacts {
  const profile = profileOf(s.league ?? 'kbo');
  if (profile.id === 'kbo') throw new Error('Korean board facts remain in the original board');
  const history = s.history.filter(h => h.year <= year).sort((a, b) => b.year - a.year);
  const table = history[0]?.table ?? [];
  const players = Object.values(s.players);
  const groups = new Map(ids.map(id => [id, players.filter(p => p.teamId === id && p.status === 'active')]));
  const raw = ids.map(id => {
    const club = s.clubs?.[id], report = club?.reports.find(r => r.year === year);
    const team = s.teams.find(t => t.id === id)!;
    const rawSide = s.profileAssignments?.leagues[id] ?? profile.founding?.baseLeagues[id];
    const side = rawSide === 'al' || rawSide === 'AL' ? 'AL' : rawSide === 'nl' || rawSide === 'NL' ? 'NL' : rawSide;
    if (side !== 'AL' && side !== 'NL' && side !== 'central' && side !== 'pacific') throw new Error('Board voter has no league assignment');
    const owned = groups.get(id)!;
    const records = players.flatMap(p => p.career.filter(c => c.year === year && !c.level && c.teamId === id).map(c => ({ p, c })));
    const prospects = owned.filter(p => futureValue(p) >= 60 && ageIn(p, year) <= 25).length;
    const deep = owned.filter(p => currentValue(p) >= 50).length;
    const bench = owned.filter(p => ageIn(p, year) >= 25 && currentValue(p) >= 45 &&
      sum(p.career.filter(c => c.year === year && !c.level).map(c => c.bat?.g ?? c.pit?.g ?? 0)) < 40).length;
    return { id, side: side as BoardSide,
      // Existing popularity is the game's market-demand measure, not census data.
      market: club?.popularity ?? profile.clubData.attendance.popularity[id] ?? team.stadium.capacity,
      revenue: report ? sum(Object.values(report.revenue)) : 0,
      pay: payroll(s, id, year), rank: table.find(row => row.teamId === id)?.rank ?? Math.ceil(ids.length / 2),
      prospects, deep, bench, foreign: owned.filter(isForeign).length,
      hitWar: sum(records.filter(r => !isPitcher(r.p)).map(r => r.c.war)),
      pitWar: sum(records.filter(r => isPitcher(r.p)).map(r => r.c.war)),
      injured: owned.filter(p => isPitcher(p) && s.injuries[p.id]).length,
      frame: sum(records.map(r => r.c.bat?.fld?.frame ?? 0)),
      overused: records.filter(r => isPitcher(r.p) && (r.c.pit?.g ?? 0) >= 70).length,
    };
  });
  const rank = (key: 'market' | 'pay', id: string) => [...raw].sort((a, b) => a[key] - b[key] || a.id.localeCompare(b.id)).findIndex(c => c.id === id);
  const meanPay = sum(raw.map(c => c.pay)) / Math.max(1, raw.length);
  const meanProspects = sum(raw.map(c => c.prospects)) / Math.max(1, raw.length);
  const meanDeep = sum(raw.map(c => c.deep)) / Math.max(1, raw.length);
  const clubs = raw.map(c => {
    const traits = new Set<Trait>();
    if (rank('pay', c.id) >= raw.length * .75) traits.add('rich');
    if (rank('market', c.id) < Math.min(10, raw.length / 2)) { traits.add('small'); traits.add('regional'); }
    if (rank('market', c.id) >= raw.length * .75) { traits.add('popular'); traits.add('tradition'); }
    if (c.rank <= raw.length / 4) traits.add('top');
    else if (c.rank > raw.length * .75) traits.add('bottom');
    else traits.add('middle');
    if (c.hitWar > c.pitWar) traits.add('hitting');
    if (c.injured >= 2) { traits.add('pitchingHurt'); traits.add('tired'); }
    if (c.prospects > meanProspects) { traits.add('prospects'); traits.add('development'); }
    if (c.deep > meanDeep) traits.add('deep');
    if (c.bench >= 3) traits.add('benchHeavy');
    if (c.foreign >= 4) traits.add('foreignHeavy');
    if (c.pay < meanPay * .7) traits.add('lowPayroll');
    if (profile.competitiveBalanceTax && c.pay > profile.competitiveBalanceTax.threshold) traits.add('overCap');
    if (c.frame < 0) traits.add('framingWeak');
    if (c.frame > 0) traits.add('framingStrong');
    if (c.revenue > 0) traits.add('gateMinded');
    if (c.overused) traits.add('tired');
    return { id: c.id, side: c.side, market: c.market, revenue: c.revenue, pay: c.pay, rank: c.rank, traits };
  });
  const bottom = (index: number) => history[index]?.table.at(-1)?.teamId;
  const small = clubs.filter(c => c.traits.has('small'));
  const drought = history.length >= 3 ? small.filter(c => history.slice(0, 3).filter(h =>
    h.series.some(series => series.high === c.id || series.low === c.id)).length <= 1).length : 0;
  // Only retained box scores establish extra innings. Do not invent a full
  // season count from scores which contain no inning field.
  const games = Object.values(s.boxes ?? {}).filter(g => g.date.startsWith(`${year}-`));
  const picks = Object.values(s.profileMlbDraftLedger?.years[year]?.picks ?? {});
  const overCap = clubs.filter(c => c.traits.has('overCap')).length;
  const causes: ProfileBoardFacts['causes'] = {
    unionMotion: .7, bargaining: .7,
    prospectsHeld: (() => {
      const rows = s.profileBoardProspects?.[year]?.rows ?? [];
      const held = new Set(rows.filter(row => row.openingOn && !row.onOpeningRoster).map(row => row.teamId)).size;
      return held >= 3 ? bound(held / Math.max(3, raw.length / 3)) : 0;
    })(),
    bottomRepeat: bottom(0) && bottom(0) === bottom(1) ? 1 : 0,
    smallMarketDrought: bound(drought / Math.max(1, small.length)),
    benchVeterans: bound(sum(raw.map(c => c.bench)) / Math.max(1, raw.length * 5)),
    foreignReliance: bound(raw.filter(c => c.foreign >= 4).length / Math.max(1, raw.length)),
    overCapClubs: overCap >= 3 ? bound(overCap / Math.max(3, raw.length / 3)) : 0,
    lowPayrollClubs: bound(raw.filter(c => c.pay < meanPay * .4).length / 3),
    unsignedPicks: picks.length ? bound(picks.filter(p => p.outcome.status !== 'signed').length / picks.length / .4) : 0,
    manyExtras: games.length ? bound(games.filter(g => (g.innings ?? 9) > 9).length / games.length / .1) : 0,
    pitcherOveruse: bound(raw.filter(c => c.overused).length / Math.max(1, raw.length / 3)),
    farmShort: bound(ids.filter(id => (s.rosters[id]?.futures.length ?? 0) < 25).length / Math.max(1, ids.length)),
  };
  return { clubs, causes };
}
