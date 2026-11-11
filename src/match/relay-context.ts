import type { LeagueState, SeriesResult } from '../league/state';
import type { StoredBox } from '../league/boxscore';
import type { GameScore } from '../league/standings';
import type { PitchFrame } from '../league/pitchfeed';
import type { ParkLayout } from '../league/layout';
import { baseProfileOf, type LeagueId } from '../rules/profile';
import { applyProfileBoardRules } from '../rules/profile-board-effects';
import type { GameRuleContext } from '../rules/game';
import labels from '../i18n/profiles/npb-relay.json';

export type RelayLocale = 'ko' | 'en' | 'ja';
export const relayText = (key: keyof typeof labels, locale: RelayLocale, values: Record<string, string | number> = {}) =>
  labels[key][locale].replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token));

/** Explicit identity and immutable profile fallback, independent of the ambient era currently being displayed. */
export function relayRendererContext(s: Pick<LeagueState, 'league' | 'leagueVersion'>) {
  const leagueId: LeagueId = s.league ?? 'kbo', profile = baseProfileOf(leagueId);
  return { leagueId, identity: `${leagueId}:${s.leagueVersion ?? profile.version}`, fallbackLayout: profile.clubData.neutralLayout() };
}

export const relayFieldLayout = (frame: Pick<PitchFrame, 'park'>, fallbackLayout: ParkLayout): ParkLayout => frame.park ?? fallbackLayout;

type SavedSeries = Pick<SeriesResult, 'round' | 'high' | 'low' | 'highWins' | 'lowWins' | 'games'>;
function savedSeries(s: LeagueState): SavedSeries[] {
  return [...s.postseason, ...s.history.flatMap((year) => year.series), ...(s.bracket?.live ?? []).map((series) => ({
    round: series.round, high: series.high, low: series.low, highWins: series.hw, lowWins: series.lw, games: series.games,
  }))];
}

function sameScore(g: GameScore, box: StoredBox): boolean {
  return g.id === box.id && g.date === box.date && g.home === box.home && g.away === box.away && g.hs === box.rhe[1][0] && g.as === box.rhe[0][0];
}

/** The winning-start credit is stored in wins, never added to this game's score. Missing/inconsistent records suppress the claim. */
function seriesCredit(series: SavedSeries | undefined): { teamId: string; wins: number } | undefined {
  if (!series || series.round !== 'po' || new Set(series.games.map((g) => g.id)).size !== series.games.length) return;
  if (series.games.some((g) => ![series.high, series.low].includes(g.home) || ![series.high, series.low].includes(g.away) || g.home === g.away)) return;
  const wins = (id: string) => series.games.filter((g) => g.hs !== g.as && (g.hs > g.as ? g.home : g.away) === id).length;
  const extra = series.highWins - wins(series.high);
  if (![1, 2].includes(extra) || series.lowWins !== wins(series.low)) return;
  return { teamId: series.high, wins: extra };
}

export interface RelayFacts {
  /** A display limit, not a claim that the current park was stored with the old game. */
  currentParkOnly: boolean;
  terminal?: 'draw' | 'complete' | 'suspended' | 'recordEnd';
  placed?: { id: string; base: 1 | 2 | 3 }[];
  advantage?: { teamId: string; wins: number };
  pitcherAtBat?: string;
}

/** Restrict the new presentation to recorded domestic NPB games. */
export function relayDomesticBox(s: LeagueState, id: string): StoredBox | undefined {
  if ((s.league ?? 'kbo') !== 'npb') return;
  const box = s.boxes?.[id] ?? s.exhibition?.boxes?.[id];
  return box && s.teams.some((team) => team.id === box.home) && s.teams.some((team) => team.id === box.away) ? box : undefined;
}

/** The frozen pitch feed reads only global boxes. Supply one recorded domestic NPB exhibition box
 * for this display call without moving the saved box, copying unrelated games, or changing the log. */
export function relayPitchState(s: LeagueState, id: string): LeagueState {
  const box = relayDomesticBox(s, id);
  return box && s.boxes?.[id] !== box ? { ...s, boxes: { ...s.boxes, [id]: box } } : s;
}

/** Identical observations feed both the supplemental notice and the caption/log projection. */
export function recordedPlacement(frame: PitchFrame): RelayFacts['placed'] {
  const trace = frame.trace;
  if (trace?.kind !== 'placedRunner' || frame.tracePhase !== 'after') return;
  const placed = trace.after.bases.flatMap((runner, n) => runner && !trace.before.bases.includes(runner) ? [{ id: runner, base: (n + 1) as 1 | 2 | 3 }] : []);
  return placed.length ? placed : undefined;
}

/** Read observations only. No RNG, roster edits, new routes, inferred pitch calls, or rule changes. */
export function relayFacts(s: LeagueState, id: string, frame: PitchFrame, ended: boolean): RelayFacts {
  const box = relayDomesticBox(s, id);
  if (!box) return { currentParkOnly: false };
  const profile = baseProfileOf('npb');
  const series = savedSeries(s).find((item) => item.games.some((g) => sameScore(g, box)));
  const rows: { phase: GameRuleContext['phase']; scores: readonly GameScore[] }[] = [
    { phase: 'postseason', scores: series?.games ?? [] }, { phase: 'regular', scores: s.scores },
    { phase: 'farm', scores: s.futures?.scores ?? [] }, { phase: 'exhibition', scores: s.exhibition?.scores ?? [] },
  ];
  const stored = rows.find((row) => row.scores.some((g) => sameScore(g, box)));
  const stopped = Object.entries(s.suspendedGames ?? {}).some(([key, game]) => key === id || game.out.gameId === id);
  const facts: RelayFacts = { currentParkOnly: true };
  if (ended) {
    const finalScoreMatches = frame.score[0] === box.rhe[0][0] && frame.score[1] === box.rhe[1][0];
    facts.terminal = stopped ? 'suspended' : stored && finalScoreMatches ? (box.rhe[0][0] === box.rhe[1][0] ? 'draw' : 'complete') : 'recordEnd';
  }
  const placed = recordedPlacement(frame);
  if (placed) facts.placed = placed;
  const advantage = seriesCredit(series);
  if (advantage) facts.advantage = advantage;
  const play = s.pbp?.[id]?.[frame.play], year = Number(box.date.slice(0, 4));
  const homeLeague = profile.founding?.baseLeagues[box.home] ?? s.profileAssignments?.leagues[box.home];
  if (stored && play?.k === 'pa' && Number.isInteger(year) && homeLeague) {
    const side = play.top ? 0 : 1;
    // A pitcher's player.role alone cannot establish a pitcher batting without a DH (e.g. a two-way DH).
    const recordedPitcher = box.bat[side].some((row) => row[0] === play.b && row[1].split(':').at(-1) === 'P') && box.pit[side].some((row) => row[0] === play.b);
    // The saved match's league/year owns the rules, even while another save is displayed.
    if (recordedPitcher && !applyProfileBoardRules(profile, s.board?.changes ?? [], year)
      .game({ year, homeId: box.home, awayId: box.away, homeLeague, phase: stored.phase }).designatedHitter) facts.pitcherAtBat = play.b;
  }
  return facts;
}
