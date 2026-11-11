/* League scenarios (league-scenarios foundation): scenarios built on each league's own character and history, and a
   new way to start, taking over a club that already exists instead of founding one. Data and pure functions only;
   connected through optional career modules (docs/LEAGUE-SCENARIOS-STEP0.md).

   Names (the user's rule for the Steam release): no real club, owner or ballpark name appears in this file or its
   texts. A scenario names a club by its game id (`pick: { club: … }`) or by a rule (the smallest market, last season's
   champion …), and its texts say `{club}`, filled at display with the club's fictional label from
   presentation/fictional-catalog.json, which the player can rename in the settings (fictional-labels.ts). A club a
   scenario creates (a new Sendai club, a club back in Montreal, the expansion candidates) has a fictional default
   name in content-messages.tsv (`content.scenario.club.*`) and is renamed the same way. Real cities and real
   events (the 2004 realignment, a franchise leaving Montreal, the move west in 1957) are history the scenarios are
   about; the clubs in them are the game's own.

   It must not contradict the game as it is:
   - The existing scenarios (league/scenarios.ts) stay as they are; these are added beside them, each for the leagues
     it lists. A founding scenario founds the way expansion.ts does. A takeover never runs the founding (no
     expansion draft, no futures-first year, no twelfth club unless the settings add one).
   - Medals use the game's gold / silver / bronze (scenarios.ts MEDALS): every goal of a tier must be met.
   - Money is given as multiples of what the game already gives (the founding budget, the club's own payroll and
     the owner's support), never as amounts, so every league's currency and scale work unchanged.
   - Taking over follows the club-move rules (clubmove.ts): what belongs to the club stays with the club. */
import { k, t, type MessageKey } from '../../i18n/index';

export type League = 'kbo' | 'npb' | 'mlb';

/** Which existing club a takeover gives the player (judged on the league as it stands at the start). */
export type Pick =
  | 'choose' // any club
  | 'bottom3' // one of last season's bottom three
  | 'worst' // last season's last place
  | 'champion' // last season's champion
  | 'smallestMarket'
  | 'lowestPayroll' // one of the three lowest payrolls
  | 'longestDrought' // the longest time since a title
  | { club: string } // a set club, by game id
  | { city: string; tenant?: boolean }; // the club of a city (tenant: the one renting a park it shares)

export type Start =
  | { kind: 'found'; city?: string | string[]; club?: string }
  | { kind: 'takeover'; pick: Pick };

/** Engine features a scenario needs; the handoff says which exist and which are new work. */
export type Need =
  | 'takeover' // start as an existing club's general manager
  | 'era' // start in a past year (era.ts shift)
  | 'merger' // two AI clubs merge before the start
  | 'distributionDraft' // a new club's players come from what others leave unprotected
  | 'expansionDraft'
  | 'realignment' // divisions or leagues redrawn
  | 'relocation' // the club moves city (relocation.ts)
  | 'tempPark' // a temporary park after a move
  | 'newPark' // building the club's own ballpark
  | 'posting' // stars leave through posting
  | 'developmentRoster' // a large development (three-digit number) roster
  | 'payrollCap' // a fixed payroll budget
  | 'fanPressure' // fan expectations weigh more
  | 'signingBan' // no free-agent signings for some seasons
  | 'foreignLimit' // fewer foreign players than the rules allow
  | 'noParent' // no owner support (the club lives on its own money)
  | 'rivalStreak'; // an AI dynasty whose title streak is tracked

/** One condition of a medal tier. `within` counts seasons from the first scored one (the start, or after the
    event named by `after`). */
export type Goal =
  | { kind: 'postseason'; within: number; times?: number }
  | { kind: 'postseasonStreak'; seasons: number }
  | { kind: 'seriesWin'; within: number } // win a postseason series
  | { kind: 'final'; within: number; times?: number } // reach the final series
  | { kind: 'pennant'; within: number; times?: number } // first in the regular season (in the club's league)
  | { kind: 'division'; within: number }
  | { kind: 'title'; within: number; times?: number } // win the final series
  | { kind: 'topThree'; within: number } // NPB A-class
  | { kind: 'wins'; within: number; wins: number } // a season of at least `wins` wins
  | { kind: 'crowd'; within: number; times: number } // average crowd × the first season's
  | { kind: 'crowdAvg'; within: number; avg: number }
  | { kind: 'homegrown'; within: number; count: number } // regulars who began on the development roster
  | { kind: 'ownPark'; within: number }
  | { kind: 'endStreak'; before: number } // the rival dynasty's streak ends before reaching this many
  | { kind: 'employed'; through: number };

export interface Medals {
  bronze: Goal[];
  silver: Goal[];
  gold: Goal[];
}

export interface Mods {
  /** × the founding budget (found) or the club's fund (takeover), × payroll budget, × owner support. */
  money?: { fund?: number; payroll?: number; support?: number };
  /** Payroll budget fixed at this × the league average payroll. */
  payrollCap?: number;
  /** × how strongly fans' expectations move crowds and trust. */
  fanPressure?: number;
  /** Seasons in which results do not count against the general manager. */
  grace?: number;
  /** × trust lost after a bad season. */
  trustLoss?: number;
  signingBanSeasons?: number;
  foreignMax?: number;
  /** × the development roster limit. */
  developmentRoster?: number;
  /** Facilities raised to at least these levels at the start (facility kind → level). */
  facilities?: Record<string, number>;
}

/** Things that happen at a set point (seasons from the start, 0 = before the first). */
export interface ScriptedEvent {
  at: number;
  kind: 'merger' | 'distributionDraft' | 'expansionDraft' | 'realignment' | 'relocationVote' | 'tempPark' | 'postingRequest' | 'dynastyStart';
  /** Event details (ids, counts); read by the event's code. */
  data?: Record<string, string | number>;
}

export interface LeagueScenario {
  id: string;
  leagues: League[];
  /** The start year (a past season) when not the league's usual start. */
  year?: number;
  start: Start;
  /** No medals: a free game under the scenario's conditions. */
  medals: Medals | null;
  stars: 1 | 2 | 3 | 4 | 5;
  mods: Mods;
  events: ScriptedEvent[];
  needs: Need[];
  /** Where scoring starts: the first season, or the season after the posted stars have both left. */
  scoreFrom?: 'start' | 'afterPosting';
  /** Documentation: the real history the scenario is about (never shown with real club names). */
  theme: string;
}

const T = (id: string) => ({ title: k(`port.content.scenario.${id}.title` as MessageKey) });

export const LEAGUE_SCENARIOS: readonly LeagueScenario[] = [
  // Every league: the takeover start
  { id: 'takeoverFree', leagues: ['kbo', 'npb', 'mlb'], start: { kind: 'takeover', pick: 'choose' }, medals: null, stars: 2, mods: {}, events: [], needs: ['takeover'],
    theme: 'The usual sports-management start: take over any club as it stands.' },
  { id: 'takeoverRebuild', leagues: ['kbo', 'npb', 'mlb'], start: { kind: 'takeover', pick: 'bottom3' }, stars: 3, mods: { grace: 1 }, events: [], needs: ['takeover'],
    medals: { bronze: [{ kind: 'postseason', within: 4 }], silver: [{ kind: 'pennant', within: 4 }], gold: [{ kind: 'title', within: 4 }] },
    theme: 'A losing club, an owner willing to wait a little.' },
  { id: 'takeoverDynasty', leagues: ['kbo', 'npb', 'mlb'], start: { kind: 'takeover', pick: 'champion' }, stars: 4, mods: { trustLoss: 1.6 }, events: [], needs: ['takeover'],
    medals: { bronze: [{ kind: 'postseasonStreak', seasons: 5 }], silver: [{ kind: 'postseasonStreak', seasons: 5 }, { kind: 'title', within: 5 }], gold: [{ kind: 'postseasonStreak', seasons: 5 }, { kind: 'title', within: 5, times: 2 }] },
    theme: 'Keeping an ageing, expensive champion on top.' },
  { id: 'takeoverSmallMarket', leagues: ['kbo', 'npb', 'mlb'], start: { kind: 'takeover', pick: 'smallestMarket' }, stars: 4, mods: { payrollCap: 0.6 }, events: [], needs: ['takeover', 'payrollCap'],
    medals: { bronze: [{ kind: 'postseason', within: 5, times: 2 }], silver: [{ kind: 'postseason', within: 5, times: 3 }], gold: [{ kind: 'title', within: 5 }] },
    theme: 'Winning without money.' },

  // KBO (game ids; the names shown are the fictional catalog's)
  { id: 'kboBusan', leagues: ['kbo'], start: { kind: 'takeover', pick: { club: 'lotte' } }, stars: 4, mods: { fanPressure: 2 }, events: [], needs: ['takeover', 'fanPressure'],
    medals: { bronze: [{ kind: 'final', within: 7 }], silver: [{ kind: 'pennant', within: 7 }], gold: [{ kind: 'title', within: 7 }] },
    theme: "Busan: the league's most passionate crowd and a title drought of more than thirty years." },
  { id: 'kboSponsor', leagues: ['kbo'], start: { kind: 'takeover', pick: { club: 'kiwoom' } }, stars: 4, mods: { money: { support: 0 } }, events: [], needs: ['takeover', 'noParent', 'posting'],
    medals: { bronze: [{ kind: 'final', within: 6 }], silver: [{ kind: 'final', within: 6, times: 2 }], gold: [{ kind: 'title', within: 6 }] },
    theme: 'A club with a naming sponsor and no parent company, living on player sales.' },

  // NPB (the clubs are the fictional catalog's; cities and events are real history)
  { id: 'npbRealignment', leagues: ['npb'], year: 2004, start: { kind: 'found', city: 'sendai', club: 'sendai' }, stars: 5, mods: { money: { fund: 0.9 } },
    events: [{ at: 0, kind: 'merger', data: { league: 'pacific' } }, { at: 0, kind: 'distributionDraft', data: { protect: 25 } }],
    needs: ['era', 'merger', 'distributionDraft'],
    medals: { bronze: [{ kind: 'topThree', within: 5 }], silver: [{ kind: 'pennant', within: 9 }], gold: [{ kind: 'title', within: 9 }] },
    theme: '2004: a Pacific League merger, the players’ strike, and a new club in Tohoku stocked from the leftovers.' },
  { id: 'npbHokkaido', leagues: ['npb'], start: { kind: 'takeover', pick: { city: 'tokyo', tenant: true } }, stars: 3, mods: {},
    events: [{ at: 0, kind: 'relocationVote', data: { city: 'sapporo' } }], needs: ['takeover', 'relocation', 'newPark'],
    medals: { bronze: [{ kind: 'crowd', within: 10, times: 1.5 }], silver: [{ kind: 'pennant', within: 10 }], gold: [{ kind: 'ownPark', within: 10 }, { kind: 'title', within: 10 }] },
    theme: 'A Tokyo tenant club moving north to Hokkaido, later building its own park.' },
  { id: 'npbIkusei', leagues: ['npb'], start: { kind: 'takeover', pick: 'choose' }, stars: 3,
    mods: { signingBanSeasons: 3, foreignMax: 2, developmentRoster: 1.5, facilities: { futuresPark: 3, dorm: 1 } }, events: [],
    needs: ['takeover', 'developmentRoster', 'signingBan', 'foreignLimit'],
    medals: { bronze: [{ kind: 'homegrown', within: 7, count: 3 }], silver: [{ kind: 'homegrown', within: 7, count: 5 }, { kind: 'pennant', within: 7 }], gold: [{ kind: 'title', within: 7 }] },
    theme: 'Three-digit numbers: winning with development players and third and fourth teams.' },
  { id: 'npbPosting', leagues: ['npb'], start: { kind: 'takeover', pick: 'choose' }, stars: 3, mods: {}, scoreFrom: 'afterPosting',
    events: [{ at: 0, kind: 'postingRequest', data: { stars: 2 } }], needs: ['takeover', 'posting'],
    medals: { bronze: [{ kind: 'topThree', within: 3 }], silver: [{ kind: 'pennant', within: 3 }], gold: [{ kind: 'title', within: 3 }] },
    theme: 'Letting stars go to the majors and winning after them; scored from the season after both leave.' },
  { id: 'npbKansai', leagues: ['npb'], start: { kind: 'takeover', pick: { city: 'nishinomiya' } }, stars: 3, mods: { fanPressure: 2 }, events: [], needs: ['takeover', 'fanPressure'],
    medals: { bronze: [{ kind: 'pennant', within: 5 }], silver: [{ kind: 'pennant', within: 5, times: 2 }], gold: [{ kind: 'title', within: 5 }] },
    theme: 'Kansai: full stands, front pages, and the pressure that comes with them.' },
  { id: 'npbShowa', leagues: ['npb'], year: 1965, start: { kind: 'takeover', pick: 'choose' }, stars: 5, mods: {},
    events: [{ at: 0, kind: 'dynastyStart', data: { city: 'tokyo', streak: 9 } }], needs: ['takeover', 'era', 'rivalStreak'],
    medals: { bronze: [{ kind: 'pennant', within: 9 }], silver: [{ kind: 'endStreak', before: 9 }], gold: [{ kind: 'title', within: 9 }] },
    theme: '1965–73: a Tokyo club wins nine straight; no DH, no development roster, the draft brand new.' },

  // MLB (the clubs are the fictional catalog's; cities and events are real history)
  { id: 'mlbExpansion', leagues: ['mlb'], start: { kind: 'found', city: ['nashville', 'saltLake', 'portland', 'charlotte', 'montreal'] }, stars: 3, mods: {},
    events: [{ at: 0, kind: 'expansionDraft' }, { at: 0, kind: 'realignment', data: { clubs: 34 } }], needs: ['expansionDraft', 'realignment'],
    medals: { bronze: [{ kind: 'postseason', within: 6 }], silver: [{ kind: 'division', within: 6 }], gold: [{ kind: 'title', within: 10 }] },
    theme: 'Expansion to 34 clubs; the candidate cities discussed in public.' },
  { id: 'mlbMontreal', leagues: ['mlb'], start: { kind: 'found', city: 'montreal', club: 'montreal' }, stars: 4, mods: {},
    events: [{ at: 0, kind: 'expansionDraft' }], needs: ['expansionDraft'],
    medals: { bronze: [{ kind: 'crowdAvg', within: 10, avg: 25_000 }], silver: [{ kind: 'postseason', within: 10 }], gold: [{ kind: 'title', within: 10 }] },
    theme: 'Montreal lost its club in 2004; in 1994 that club led the league when the strike ended the season.' },
  { id: 'mlbMoneyball', leagues: ['mlb'], year: 2002, start: { kind: 'takeover', pick: 'lowestPayroll' }, stars: 4, mods: { payrollCap: 0.4 }, events: [], needs: ['takeover', 'era', 'payrollCap'],
    medals: { bronze: [{ kind: 'postseason', within: 5, times: 3 }], silver: [{ kind: 'wins', within: 5, wins: 100 }], gold: [{ kind: 'title', within: 5 }] },
    theme: 'Early 2000s: a low-payroll club finding undervalued on-base skills.' },
  { id: 'mlbProcess', leagues: ['mlb'], start: { kind: 'takeover', pick: 'worst' }, stars: 4, mods: { grace: 3, trustLoss: 1.3 }, events: [], needs: ['takeover'],
    medals: { bronze: [{ kind: 'postseason', within: 7 }], silver: [{ kind: 'pennant', within: 7 }], gold: [{ kind: 'title', within: 7 }] },
    theme: 'A full teardown: three judged-free years, then results.' },
  { id: 'mlbCurse', leagues: ['mlb'], start: { kind: 'takeover', pick: { city: 'chicago' } }, stars: 4, mods: { fanPressure: 1.5 }, events: [], needs: ['takeover', 'fanPressure'],
    medals: { bronze: [{ kind: 'seriesWin', within: 8 }], silver: [{ kind: 'pennant', within: 8 }], gold: [{ kind: 'title', within: 8 }] },
    theme: 'Chicago, 1945: a fan and his goat turned away, and a drought blamed on the curse for decades.' },
  { id: 'mlbWestward', leagues: ['mlb'], year: 1957, start: { kind: 'takeover', pick: { city: 'newYork' } }, stars: 5, mods: {},
    events: [{ at: 0, kind: 'relocationVote', data: { city: 'losAngeles' } }, { at: 1, kind: 'tempPark', data: { seasons: 3 } }], needs: ['takeover', 'era', 'relocation', 'tempPark', 'newPark'],
    medals: { bronze: [{ kind: 'crowd', within: 10, times: 2 }], silver: [{ kind: 'ownPark', within: 10 }], gold: [{ kind: 'title', within: 10 }] },
    theme: '1957–58: a Brooklyn club moves to the West Coast and plays in a temporary park while its new one is built.' },
];

// Every scenario has its title key (the build's i18n check fails on a missing one); this keeps them referenced.
export const SCENARIO_TITLES = Object.fromEntries(LEAGUE_SCENARIOS.map((s) => [s.id, T(s.id).title]));

export type TextPart = 'title' | 'tagline' | 'story1' | 'story2' | 'goal';

/** A scenario's text in the display language. `club` fills `{club}` (pass the fictional label, which follows the
    player's renaming). */
export const scenarioText = (id: string, part: TextPart, club = '') => t(`port.content.scenario.${id}.${part}` as MessageKey, { club });

/** The fictional default name of a club a scenario creates (`content.scenario.club.*`); renamed like any other. */
export const scenarioClubName = (club: string, part: 'name' | 'short' = 'name') => k(`port.content.scenario.club.${club}.${part}` as MessageKey);

export const scenariosFor = (league: League) => LEAGUE_SCENARIOS.filter((s) => s.leagues.includes(league));
export const leagueScenario = (id: string) => LEAGUE_SCENARIOS.find((s) => s.id === id) ?? null;
