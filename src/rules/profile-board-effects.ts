import type { LeagueProfile } from './profile';
import type { SimultaneousDraftPolicy } from './draft';
import { mlbContractQuote } from './profiles/mlb-contracts';
import { AGENDA } from '../content/board/agenda';
import { PROFILE_BOARD_DEFERRED, profileBoardValues } from './profile-board';
import { applyProfileBoardGame, savedProfileBoardValue, type ProfileBoardChange } from './profile-board';

/** Build a transient view from existing BoardChange records. The base profile and
 * saved records remain untouched; callers cache this view for their era context. */
export function applyProfileBoardRules(base: LeagueProfile, changes: readonly ProfileBoardChange[], year = Infinity): LeagueProfile {
  if (base.id === 'kbo') return base;
  const catalogue = AGENDA[base.id], deferred = PROFILE_BOARD_DEFERRED[base.id];
  changes = changes.filter(row => Number.isInteger(row.from) && !deferred[row.item] && catalogue.some(item => item.id === row.item && profileBoardValues(base, item, row.from).includes(row.value)));
  if (!changes.some(row => row.from <= year)) return base;
  const value = (item: string) => savedProfileBoardValue(changes, item, year);
  let out = base;
  const put = (patch: Partial<LeagueProfile>) => { out = { ...out, ...patch }; };
  if (base.id === 'npb') {
    const domestic = value('faDomestic'), overseas = value('faOverseas');
    if (domestic !== undefined || overseas !== undefined) {
      const fa = { ...base.rules.freeAgency };
      if (domestic !== undefined) {
        fa.seasonsHighSchool = domestic || Infinity;
        fa.seasonsCollege = domestic ? Math.max(1, domestic - (base.rules.freeAgency.seasonsHighSchool - base.rules.freeAgency.seasonsCollege)) : Infinity;
      }
      if (overseas !== undefined) fa.seasonsOverseas = overseas || Infinity;
      put({ rules: { ...out.rules, freeAgency: fa }, ...(base.contracts && overseas !== undefined
        ? { contracts: { ...base.contracts, fa: { ...base.contracts.fa, overseasYears: overseas || Infinity } } } : {}) });
    }
    const foreign = value('foreignActive');
    if (foreign !== undefined && base.registration) put({ registration: { ...base.registration,
      foreign: { ...base.registration.foreign, registered: foreign,
        expansionRegistered: foreign + (base.registration.foreign.expansionRegistered - base.registration.foreign.registered) } } });
    if (value('draftMethod') !== undefined && base.draftPolicy?.firstRound === 'simultaneous-repeat-lottery')
      put({ draftPolicy: { ...base.draftPolicy, ...(value('draftMethod') === 1 ? { firstRoundMode: 'reverse' as const } : {}) } });
    if (value('climax') !== undefined && base.postseason.style === 'climax')
      put({ postseason: { ...base.postseason, ...(value('climax') === 0 ? { leagueChampionsOnly: true as const } : {}) },
        rules: { ...out.rules, league: { ...out.rules.league, postseasonClubs: value('climax') === 0 ? 2 : 6 } } });
    const posting = value('postingSeasons');
    if (posting !== undefined && base.rules.posting) put({ rules: { ...out.rules, posting: { ...base.rules.posting, seasons: posting } },
      money: { ...out.money, postingSeasons: () => posting } });
    const reduction = value('salaryReduction');
    if (reduction !== undefined && out.contracts) put({ contracts: { ...out.contracts,
      salary: { ...out.contracts.salary, reduction: { ...out.contracts.salary.reduction, atOrBelow: reduction / 100 } } } });
    if (base.draftPolicy?.firstRound === 'simultaneous-repeat-lottery') {
      const development = value('developmentRoster'), active = value('activeDraft');
      if (development !== undefined || active !== undefined) put({ draftPolicy: { ...(out.draftPolicy as SimultaneousDraftPolicy),
        development: { ...base.draftPolicy.development, ...(development === undefined ? {} : { organizationTarget: development,
          rounds: development === 0 ? 0 : base.draftPolicy.development.rounds }) },
        active: { ...base.draftPolicy.active, ...(active === undefined ? {} : { firstYear: active ? -Infinity : Infinity }) } } });
    }
  } else {
    const fa = value('reserveClause') === 1 ? Infinity : value('faSeasons');
    if (fa !== undefined && base.serviceArbitration) put({ serviceArbitration: { ...base.serviceArbitration,
      freeAgencyYears: fa, quote: input => mlbContractQuote(input, fa) }, rules: { ...out.rules,
      freeAgency: { ...out.rules.freeAgency, seasonsHighSchool: fa, seasonsCollege: fa, seasonsOverseas: fa } },
      ...(out.contracts ? { contracts: { ...out.contracts, fa: { ...out.contracts.fa, overseasYears: fa } } } : {}) });
    if (base.draftPolicy?.firstRound === 'weighted-order-lottery') {
      const rounds = value('draftRounds'), lottery = value('lottery');
      if (rounds !== undefined || lottery !== undefined) put({ draftPolicy: { ...base.draftPolicy,
        ...(rounds === undefined ? {} : { normalRounds: rounds }),
        lottery: { ...base.draftPolicy.lottery, ...(lottery === undefined ? {} : { picks: lottery }) } } });
    }
    const abs = value('abs');
    if (abs !== undefined && [0, 1, 2].includes(abs)) put({ umpiring: { absLevel: abs as 0 | 1 | 2 } });
    const cap = value('cap');
    if (cap !== undefined && base.competitiveBalanceTax) put({ competitiveBalanceTax: { ...base.competitiveBalanceTax,
      threshold: base.competitiveBalanceTax.threshold * cap / 100 } });
    const roster = value('rosterLimit');
    if (roster !== undefined && base.majorRoster) put({ rules: { ...out.rules, league: { ...out.rules.league,
      firstTeam: { registered: roster, active: roster } } }, majorRoster: { ...base.majorRoster,
      regular: { ...base.majorRoster.regular, active: roster, minimum: Math.min(base.majorRoster.regular.minimum, roster) },
      september: { ...base.majorRoster.september, active: Math.max(base.majorRoster.september.active, roster) } } });
  }
  // Match-year filtering remains inside the callback: a vote for next season
  // cannot change a game still being played in the old season.
  if (changes.some(row => ['centralDH', 'alDH', 'universalDH', 'extras', 'ghostRunner'].includes(row.item)))
    put({ game: context => applyProfileBoardGame(base, context, changes, base.game(context)) });
  if (out !== base) {
    const saved = changes;
    out = { ...out, rulesOfYear: (season, history) => {
      const original = base.rulesOfYear(season, history);
      const at = (item: string) => savedProfileBoardValue(saved, item, season);
      let result = original;
      const fa = at(base.id === 'npb' ? 'faDomestic' : 'faSeasons');
      if (fa !== undefined) result = { ...result, freeAgencySeasons: fa || Infinity };
      if (base.id === 'npb') {
        const foreign = at('foreignActive'), development = at('developmentRoster'), active = at('activeDraft'), extras = at('extras');
        if (foreign !== undefined) result = { ...result, foreign: { ...result.foreign, hold: foreign } };
        if (development !== undefined) result = { ...result, development: development > 0 };
        if (active !== undefined) result = { ...result, secondDraft: active === 1 };
        if (extras !== undefined) result = { ...result, extraInnings: extras === 0 ? 12 : null };
      } else {
        const roster = at('rosterLimit');
        if (roster !== undefined) result = { ...result, firstTeam: { registered: roster, active: roster } };
        if (at('reserveClause') === 1) result = { ...result, freeAgencySeasons: Infinity };
      }
      return result;
    } };
  }
  return out;
}
