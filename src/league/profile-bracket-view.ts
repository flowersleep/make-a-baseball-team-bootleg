import { k, type Locale } from '../i18n';
import { leagueProfile } from '../rules/profile';
import type { SeriesRules } from '../rules/postseason';
import { firstTeamIds, type LeagueState, type SeriesResult } from './state';
import { result, seriesOver, type Bracket, type BracketRound, type BracketSeries, type BracketSide, type BracketView } from './postseason';
import { competitionLeagueLabel, competitionText, profileCompetitionSchedule } from './profile-competition-view';

export function profileRoundLabel(round: SeriesResult['round'], locale: Locale = 'ko'): string {
  const format = leagueProfile().postseason;
  if (round === 'ks') return k(leagueProfile().terms.finalSeries);
  return competitionText(round === 'wildcard' ? 'wildcard' : round === 'semipo'
    ? format.style === 'climax' ? 'firstStage' : 'divisionSeries'
    : format.style === 'climax' ? 'finalStage' : 'leagueFinal', {}, locale);
}

/** Complete display tree, including paths not yet played. No change to draws, records, or advancement. */
export function profileBracketView(s: LeagueState, b: Bracket, locale: Locale = 'ko'): BracketView {
  const format = leagueProfile().postseason;
  if (format.style === 'legacy') throw new Error('A profile bracket needs a profile postseason format');
  const schedule = profileCompetitionSchedule(s)!;
  const count = format.leagueChampionsOnly ? 1 : format.style === 'mlb12' ? 6 : 3;
  const groups = [b.seeds.slice(0, count), b.seeds.slice(count, count * 2)];
  const leagueLabel = (index: number) => competitionLeagueLabel(b.profileLeagueIds?.[index] ?? schedule.leagues[index]!.id, index, locale);
  const side = (id: string | undefined, fallback = ''): BracketSide => {
    if (!id) return { teamId: null, label: fallback };
    const index = b.seeds.indexOf(id), group = Math.floor(index / count), seed = index % count + 1;
    if (index < 0) return { teamId: id, label: fallback };
    const parts = [competitionText('seed', { league: leagueLabel(group), number: seed }, locale)];
    if (format.style === 'mlb12' && !format.leagueChampionsOnly) {
      const divisions = schedule.leagues[group]!.divisions;
      const division = divisions.findIndex((ids) => ids.includes(id));
      parts.push(seed <= divisions.length ? competitionText('divisionWinner', { number: division + 1 }, locale) : competitionText('wildcardQualifier', {}, locale));
      if (seed <= 2) parts.push(competitionText('bye', {}, locale));
    }
    return { teamId: id, label: parts.join(' · ') };
  };
  const live = b.done ? [] : b.live;
  const completed = [...s.postseason, ...live.filter(seriesOver).map(result)];
  const marks = (high: string, games: SeriesResult['games']): BracketSeries['games'] => games.map((game) => {
    const [mine, theirs] = game.home === high ? [game.hs, game.as] : [game.as, game.hs];
    return { id: game.id, date: game.date, mark: mine > theirs ? 'w' : mine < theirs ? 'l' : 't', score: `${mine}-${theirs}` };
  });
  const winner = (round: SeriesResult['round'], ids: readonly string[]) => completed.find((x) => x.round === round && ids.includes(x.high) && ids.includes(x.low))?.winner;
  const path = (round: SeriesResult['round'], ids: readonly string[], group: number, number: number) => side(winner(round, ids),
    competitionText('winnerPath', { league: leagueLabel(group), round: profileRoundLabel(round, locale), number }, locale));
  const card = (round: SeriesResult['round'], high: BracketSide, low: BracketSide, candidates: readonly string[], rules: SeriesRules): BracketSeries => {
    const finished = completed.find((x) => x.round === round && candidates.includes(x.high) && candidates.includes(x.low));
    const playing = live.find((x) => x.round === round && candidates.includes(x.high) && candidates.includes(x.low));
    if (finished) {
      const games = marks(finished.high, finished.games);
      return { round, high: side(finished.high), low: side(finished.low), hw: finished.highWins, lw: finished.lowWins,
        need: finished.profileNeed ?? rules.wins, completion: rules, games, state: 'done', winner: finished.winner, next: null,
        headStart: Math.max(0, finished.highWins - games.filter((game) => game.mark === 'w').length) };
    }
    if (playing) {
      const games = marks(playing.high, playing.games);
      return { round, high: side(playing.high), low: side(playing.low), hw: playing.hw, lw: playing.lw,
        need: playing.need, completion: playing.completion, games, state: 'live', winner: null,
        next: { date: playing.date, game: playing.i + 1 }, headStart: Math.max(0, playing.hw - games.filter((game) => game.mark === 'w').length) };
    }
    return { round, high, low, hw: 0, lw: 0, need: rules.wins, completion: rules, games: [], state: 'waiting', winner: null, next: null,
      headStart: rules.headStart ?? 0, headStartPending: format.style === 'climax' && round === 'po' && !!format.enhancedLeagueFinal };
  };
  const rounds: BracketRound[] = [];
  const add = (round: SeriesResult['round'], series: BracketSeries[]) => rounds.push({ round, label: profileRoundLabel(round, locale), series,
    state: series.every((x) => x.state === 'done') ? 'done' : series.some((x) => x.state === 'live') ? 'live' : 'waiting' });
  if (format.leagueChampionsOnly) {
    // Both regular-season league leaders go directly to the same final-series card.
  } else if (format.style === 'mlb12') {
    add('wildcard', groups.flatMap((seeds) => [[seeds[2]!, seeds[5]!], [seeds[3]!, seeds[4]!]].map(([high, low]) => card('wildcard', side(high), side(low), [high!, low!], format.wildcard))));
    add('semipo', groups.flatMap((seeds, group) => [
      card('semipo', side(seeds[0]), path('wildcard', [seeds[3]!, seeds[4]!], group, 2), [seeds[0]!, seeds[3]!, seeds[4]!], format.division),
      card('semipo', side(seeds[1]), path('wildcard', [seeds[2]!, seeds[5]!], group, 1), [seeds[1]!, seeds[2]!, seeds[5]!], format.division),
    ]));
    add('po', groups.map((seeds, group) => card('po', path('semipo', [seeds[0]!, seeds[3]!, seeds[4]!], group, 1),
      path('semipo', [seeds[1]!, seeds[2]!, seeds[5]!], group, 2), seeds, format.leagueFinal)));
  } else {
    add('semipo', groups.map((seeds) => card('semipo', side(seeds[1]), side(seeds[2]), seeds.slice(1), format.first)));
    add('po', groups.map((seeds, group) => card('po', side(seeds[0]), path('semipo', seeds.slice(1), group, 1), seeds, format.leagueFinal)));
  }
  const finalists = groups.map((seeds, group) => side(format.leagueChampionsOnly ? seeds[0] : winner('po', seeds), competitionText('leagueChampion', { league: leagueLabel(group) }, locale)));
  add('ks', [card('ks', finalists[0]!, finalists[1]!, b.seeds, format.final)]);
  const champion = completed.find((x) => x.round === 'ks')?.winner ?? null;
  const me = s.user?.teamId;
  let ours: string | null = null;
  if (me && firstTeamIds(s).includes(me)) {
    const mine = rounds.flatMap((round) => round.series).filter((x) => x.high.teamId === me || x.low.teamId === me);
    const playing = mine.find((x) => x.state === 'live'), lost = mine.find((x) => x.state === 'done' && x.winner !== me), waiting = mine.find((x) => x.state === 'waiting');
    ours = !b.seeds.includes(me) ? competitionText('missed', {}, locale)
      : playing ? competitionText('live', { round: profileRoundLabel(playing.round, locale), wins: playing.high.teamId === me ? playing.hw : playing.lw,
        losses: playing.high.teamId === me ? playing.lw : playing.hw, game: playing.next!.game }, locale)
      : lost ? competitionText(lost.round === 'ks' ? 'runnerUp' : 'eliminated', { round: profileRoundLabel(lost.round, locale) }, locale)
      : champion === me ? competitionText('champion', {}, locale)
      : waiting ? competitionText('waiting', { round: profileRoundLabel(waiting.round, locale) }, locale) : competitionText('qualified', {}, locale);
  }
  return { year: s.year, rounds, champion, ours };
}
