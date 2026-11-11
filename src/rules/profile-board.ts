import { AGENDA, defaultFor, type AgendaItem, type BoardLeague } from '../content/board/agenda';
import type { LeagueProfile } from './profile';
import type { LeagueGameRules, GameRuleContext } from './game';

/** Same saved change shape as the original board. New league item names do not
 * extend the Korean agenda or consume any of its random stream. */
export interface ProfileBoardChange { from: number; item: string; value: number; manual?: boolean }

/** An explicit closed window retains unsupported motions in the catalogue while
 * keeping votes with no implemented effect off the meeting agenda. */
export const PROFILE_BOARD_DEFERRED: Readonly<Record<BoardLeague, Readonly<Record<string, string>>>> = {
  npb: {
    reverseNomination: 'No pre-draft direct amateur signing path.',
    amateurOverseasBan: 'No returning-amateur eligibility record.',
    farmExpansion: 'Independent farm clubs are outside the approved affiliated-only scope.',
    expansion: 'The approved schedule supports 14 clubs, not an additional expansion.',
    interleague: 'The approved 143-game schedule has a fixed interleague allocation.',
  },
  mlb: {
    amateurDraft: 'Historical amateur acquisition belongs to the later S5 scenario integration.',
    internationalDraft: 'The approved simple international market has no draft order.',
    qualifyingOffer: 'The simplified profile explicitly excludes qualifying offers.',
    salaryFloor: 'No payroll-floor enforcement or distribution rule.',
    bonusBaby: 'No historical high-bonus mandatory-registration path.',
    postseason: 'Only the approved twelve-club postseason is integrated.',
    pitchClock: 'The plate-appearance engine does not simulate pitch-clock violations.',
    shiftBan: 'The engine does not store fielding alignment legality.',
    games: 'The approved fixtures and balanced expansion schedule contain 162 games.',
    expansion: 'The approved alignment supports 32 clubs, not an additional expansion.',
  },
};

export function profileBoardCatalogue(league: BoardLeague): readonly AgendaItem[] {
  return AGENDA[league].map(item => PROFILE_BOARD_DEFERRED[league][item.id]
    ? { ...item, window: { from: 1, until: 0 } } : item);
}

export function savedProfileBoardValue(changes: readonly ProfileBoardChange[], item: string, year = Infinity): number | undefined {
  let value: number | undefined;
  for (const change of changes) if (change.item === item && change.from <= year) value = change.value;
  return value;
}

/** Actual profile values take precedence over generic modern values in the agenda.
 * In particular, Japanese foreign registration is five (six during expansion),
 * and the simplified US profile has no qualifying-offer compensation. */
export function profileBoardDefault(profile: LeagueProfile, item: AgendaItem, year: number, historical = false): number {
  if (historical) {
    const value = defaultFor(item, year);
    if (value !== 'profile') return value;
  }
  const r = profile.rules;
  switch (item.id) {
    case 'centralDH': return year >= 2027 ? 1 : 0;
    case 'alDH': return 1;
    case 'universalDH': return 1;
    case 'faDomestic': return r.freeAgency.seasonsHighSchool;
    case 'faOverseas': return r.freeAgency.seasonsOverseas;
    case 'faSeasons': return profile.serviceArbitration?.freeAgencyYears ?? r.freeAgency.seasonsHighSchool;
    case 'foreignActive': return profile.registration?.foreign.registered ?? 0;
    case 'postingSeasons': return r.posting?.seasons ?? 0;
    case 'developmentRoster': return profile.draftPolicy?.firstRound === 'simultaneous-repeat-lottery' ? profile.draftPolicy.development.organizationTarget : 0;
    case 'salaryReduction': return (profile.contracts?.salary.reduction.atOrBelow ?? 0) * 100;
    case 'draftRounds': return profile.draftPolicy?.normalRounds ?? r.draft.rounds;
    case 'lottery': return profile.draftPolicy?.firstRound === 'weighted-order-lottery' ? profile.draftPolicy.lottery.picks : 0;
    case 'rosterLimit': return profile.majorRoster?.regular.active ?? r.league.firstTeam.registered;
    case 'games': return r.league.gamesPerClub;
    case 'postseason': return r.league.postseasonClubs;
    case 'qualifyingOffer': return 0;
    case 'abs': return profile.umpiring?.absLevel ?? 0;
    case 'farmExpansion': return 0;
  }
  const value = defaultFor(item, year);
  return value === 'profile' ? 0 : value;
}

/** S4/S5 can freeze their historical start in the existing BoardChange container.
 * The source catalogue retains unsupported historical rules for those later
 * scenarios; this does not enable an unimplemented schedule or acquisition path. */
export function profileHistoricalBoardChanges(profile: LeagueProfile, startYear: number): ProfileBoardChange[] {
  if (profile.id === 'kbo') return [];
  if (!Number.isInteger(startYear) || startYear < 1000 || startYear > 9999) throw new Error('Invalid historical board year');
  return profileBoardCatalogue(profile.id).map(item => ({ from: startYear, item: item.id,
    value: profileBoardDefault(profile, item, startYear, true) }));
}

/** Keep the accepted profile default selectable even when the generic agenda
 * starts at another value (Japanese posting eligibility and development slots). */
export function profileBoardValues(profile: LeagueProfile, item: AgendaItem, year: number, historical = false): readonly number[] {
  const initial = profileBoardDefault(profile, item, year, historical);
  return Number.isFinite(initial) && !item.values.includes(initial) ? [...item.values, initial].sort((a, b) => a - b) : item.values;
}

/** Match-scoped rules: no profile lookup during a pitch and no alteration of the
 * base profile. With no voted changes, the original callback result is returned. */
export function applyProfileBoardGame(profile: LeagueProfile, context: GameRuleContext,
  changes: readonly ProfileBoardChange[], original: LeagueGameRules): LeagueGameRules {
  if (profile.id === 'kbo' || !changes.length) return original;
  const value = (item: string) => savedProfileBoardValue(changes, item, context.year);
  let out = original;
  const put = (patch: Partial<LeagueGameRules>) => { out = { ...out, ...patch }; };
  if (profile.id === 'npb') {
    const dh = value('centralDH');
    if (dh !== undefined && context.phase !== 'farm' && context.homeLeague === 'central') put({ designatedHitter: dh === 1 });
    const extras = value('extras');
    if (extras !== undefined) {
      put({ maxInnings: extras === 0 ? 12 : null, ties: extras === 0 });
      if (extras === 1) put({ ghostRunner: { from: (context.regulationInnings ?? 9) + 1, base: 2, scope: 'all' } });
      else { out = { ...out }; delete out.ghostRunner; }
    }
  } else {
    const dh = value('universalDH'), al = value('alDH');
    if (dh !== undefined) put({ designatedHitter: context.phase === 'farm' || dh === 1 || context.homeLeague?.toLowerCase() === 'al' && al !== 0 });
    else if (al !== undefined && context.homeLeague?.toLowerCase() === 'al') put({ designatedHitter: al === 1 });
    const runner = value('ghostRunner');
    if (runner !== undefined && (context.phase === 'regular' || context.phase === 'farm')) {
      if (runner) put({ ghostRunner: { from: (context.regulationInnings ?? 9) + 1, base: 2, scope: 'all' } });
      else { out = { ...out }; delete out.ghostRunner; }
    }
  }
  return out;
}
