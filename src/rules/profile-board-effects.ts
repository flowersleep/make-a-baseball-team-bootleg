import type { LeagueProfile } from './profile';
import { applyProfileBoardGame, savedProfileBoardValue, type ProfileBoardChange } from './profile-board';

/** Build a transient view from existing BoardChange records. The base profile and
 * saved records remain untouched; callers cache this view for their era context. */
export function applyProfileBoardRules(base: LeagueProfile, changes: readonly ProfileBoardChange[], year = Infinity): LeagueProfile {
  if (base.id === 'kbo' || !changes.some(row => row.from <= year)) return base;
  const value = (item: string) => savedProfileBoardValue(changes, item, year);
  let out = base;
  const put = (patch: Partial<LeagueProfile>) => { out = { ...out, ...patch }; };
  if (base.id === 'npb') {
    const domestic = value('faDomestic'), overseas = value('faOverseas');
    if (domestic !== undefined || overseas !== undefined) {
      const fa = { ...base.rules.freeAgency };
      if (domestic !== undefined) { fa.seasonsHighSchool = domestic || Infinity; fa.seasonsCollege = domestic || Infinity; }
      if (overseas !== undefined) fa.seasonsOverseas = overseas || Infinity;
      put({ rules: { ...out.rules, freeAgency: fa }, ...(base.contracts && overseas !== undefined
        ? { contracts: { ...base.contracts, fa: { ...base.contracts.fa, overseasYears: overseas || Infinity } } } : {}) });
    }
    const foreign = value('foreignActive');
    if (foreign !== undefined && base.registration) put({ registration: { ...base.registration,
      foreign: { ...base.registration.foreign, registered: foreign,
        expansionRegistered: foreign + (base.registration.foreign.expansionRegistered - base.registration.foreign.registered) } } });
    const posting = value('postingSeasons');
    if (posting !== undefined && base.rules.posting) put({ rules: { ...out.rules, posting: { ...base.rules.posting, seasons: posting } },
      money: { ...out.money, postingSeasons: () => posting } });
    const reduction = value('salaryReduction');
    if (reduction !== undefined && out.contracts) put({ contracts: { ...out.contracts,
      salary: { ...out.contracts.salary, reduction: { ...out.contracts.salary.reduction, atOrBelow: reduction / 100 } } } });
    if (base.draftPolicy?.firstRound === 'simultaneous-repeat-lottery') {
      const development = value('developmentRoster'), active = value('activeDraft');
      if (development !== undefined || active !== undefined) put({ draftPolicy: { ...base.draftPolicy,
        development: { ...base.draftPolicy.development, ...(development === undefined ? {} : { organizationTarget: development,
          rounds: development === 0 ? 0 : base.draftPolicy.development.rounds }) },
        active: { ...base.draftPolicy.active, ...(active === undefined ? {} : { firstYear: active ? -Infinity : Infinity }) } } });
    }
  } else {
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
  return out;
}
