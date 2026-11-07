import type { LeagueSchedule } from '../rules/schedule';
import type { ProfilePostseason, SeriesRules } from '../rules/postseason';
import type { StandingRow } from './standings';
import { addDays, live, result, type Bracket, type LiveSeries } from './postseason';

type Format = Exclude<ProfilePostseason, { style: 'legacy' }>;

function series(round: LiveSeries['round'], high: string, low: string, rules: SeriesRules, date: string): LiveSeries {
  if (!high || !low || high === low || rules.wins < 1 || !rules.homes.length || (rules.headStart ?? 0) >= rules.wins) throw new Error('Invalid profile postseason series');
  return { ...live(round, high, low, rules.wins, [...rules.homes], date, rules.headStart), completion: {
    atLimit: rules.atLimit,
    ...(rules.decisiveAfter === undefined ? {} : { decisiveAfter: rules.decisiveAfter }),
    ...(rules.clinchWhenCannotPass === undefined ? {} : { clinchWhenCannotPass: rules.clinchWhenCannotPass }),
    ...(rules.homeTieClinches === undefined ? {} : { homeTieClinches: rules.homeTieClinches }),
    ...(rules.restAfterGames === undefined ? {} : { restAfterGames: [...rules.restAfterGames] }),
  } };
}

/** The standings resolver supplies an ordered table. This layer chooses qualifiers and preserves fixed brackets. */
export function drawProfilePostseason(year: number, date: string, table: StandingRow[], schedule: LeagueSchedule, format: Format): Bracket {
  if (schedule.leagues.length !== 2) throw new Error('This postseason needs two leagues');
  const groups = schedule.leagues.map((league) => {
    const ids = league.divisions.flat();
    const ranked = table.filter((r) => ids.includes(r.teamId)).map((r) => r.teamId);
    if (new Set(ranked).size !== ids.length) throw new Error('Postseason standings do not cover the league');
    if (format.leagueChampionsOnly) return ranked.slice(0, 1);
    if (format.style === 'climax') {
      if (ranked.length < 3) throw new Error('Climax postseason needs three qualifiers per league');
      return ranked.slice(0, 3);
    }
    if (![3, 4].includes(league.divisions.length) || ranked.length < 6) throw new Error('MLB12 needs three or four divisions and six qualifiers per league');
    const winners = league.divisions.map((d) => ranked.find((id) => d.includes(id))!);
    return [...ranked.filter((id) => winners.includes(id)), ...ranked.filter((id) => !winners.includes(id)).slice(0, 6 - winners.length)];
  });
  if (format.leagueChampionsOnly) {
    const finalists = groups.flat().sort((a, b) => table.findIndex(r => r.teamId === a) - table.findIndex(r => r.teamId === b));
    if (format.style === 'climax' && format.finalFirstHomeLeague) {
      const side = format.finalFirstHomeLeague[year % 2 === 0 ? 'even' : 'odd'];
      const home = groups[schedule.leagues.findIndex(league => league.id === side)]?.[0];
      if (!home) throw new Error('Missing final home league');
      finalists.sort((a, b) => Number(b === home) - Number(a === home));
    }
    return { year, mode: 'two', style: format.style === 'climax' ? 'npb' : 'mlb12', profileFormat: true,
      profileLeagueIds: schedule.leagues.map(league => league.id), stage: format.style === 'climax' ? 2 : 3,
      seeds: groups.flat(), live: [series('ks', finalists[0]!, finalists[1]!, format.final, date)], done: false };
  }
  const opening = groups.flatMap((seeds) => format.style === 'climax'
    ? [series('semipo', seeds[1]!, seeds[2]!, format.first, date)]
    : [series('wildcard', seeds[2]!, seeds[5]!, format.wildcard, date), series('wildcard', seeds[3]!, seeds[4]!, format.wildcard, date)]);
  return { year, mode: 'two', style: format.style === 'climax' ? 'npb' : 'mlb12', profileFormat: true, profileLeagueIds: schedule.leagues.map((league) => league.id), stage: 0, seeds: groups.flat(), live: opening, done: false };
}

export function advanceProfilePostseason(b: Bracket, ended: LiveSeries[], table: StandingRow[], format: Format): LiveSeries[] | null {
  if (format.leagueChampionsOnly) return null;
  const end = ended.reduce((last, x) => x.date > last ? x.date : last, '');
  const date = addDays(end, format.roundRestDays);
  const winnerAgainst = (id: string) => {
    const played = ended.find((x) => x.high === id || x.low === id);
    if (!played) throw new Error(`Missing postseason series for ${id}`);
    return result(played).winner;
  };
  const size = format.style === 'climax' ? 3 : 6;
  const groups = [b.seeds.slice(0, size), b.seeds.slice(size, 2 * size)];
  if (format.style === 'climax' && b.stage === 0) return groups.map((seeds) => {
    const champion = seeds[0]!, challenger = winnerAgainst(seeds[1]!);
    const high = table.find((row) => row.teamId === champion), low = table.find((row) => row.teamId === challenger);
    if (!high || !low) throw new Error('Missing league-final standings');
    const extra = format.enhancedLeagueFinal;
    const gap = (high.w - low.w + low.l - high.l) / 2;
    const rules = extra && (gap >= extra.gamesBehindAtLeast || low.pct < extra.challengerPercentageBelow) ? extra.series : format.leagueFinal;
    return series('po', champion, challenger, rules, date);
  });
  if (format.style === 'mlb12') {
    if (b.stage === 0) return groups.flatMap((seeds) => [series('semipo', seeds[0]!, winnerAgainst(seeds[3]!), format.division, date), series('semipo', seeds[1]!, winnerAgainst(seeds[2]!), format.division, date)]);
    if (b.stage === 1) return groups.map((seeds) => {
      const winners = [winnerAgainst(seeds[0]!), winnerAgainst(seeds[1]!)].sort((a, z) => seeds.indexOf(a) - seeds.indexOf(z));
      return series('po', winners[0]!, winners[1]!, format.leagueFinal, date);
    });
  }
  if (b.stage === (format.style === 'climax' ? 1 : 2)) {
    const winners = ended.map((x) => result(x).winner).sort((a, z) => table.findIndex((r) => r.teamId === a) - table.findIndex((r) => r.teamId === z));
    if (format.style === 'climax' && format.finalFirstHomeLeague) {
      const league = format.finalFirstHomeLeague[b.year % 2 === 0 ? 'even' : 'odd'];
      const index = b.profileLeagueIds?.indexOf(league) ?? -1;
      if (index < 0) throw new Error('Final-series home league is missing from bracket');
      const home = winners.find((id) => groups[index]?.includes(id));
      if (!home) throw new Error('Final-series home league has no champion');
      winners.sort((a, z) => Number(z === home) - Number(a === home));
    }
    return [series('ks', winners[0]!, winners[1]!, format.final, addDays(end, format.finalRestDays))];
  }
  return null;
}
