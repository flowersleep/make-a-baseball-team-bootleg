import type {USFinanceProfile} from './rules';
import type {NamedUSClub,ExpansionLocation} from './names';
import type {USPersonnel} from './personnel';
import type {USExpansionSession} from './expansion-session';
import type {USSeason} from './season';
import type {USCalendarPlan} from './calendar';
import type {USLevel} from './player-supply';
import type {USHistoryCheckpoint} from './historical-initializer';
import type {USOffseasonSession} from './offseason-session';
import type {USCompletedSeason} from './completed-season';
import type {USRecruitmentCalendar} from './recruitment-calendar';

export type USProgressionRecords=Pick<USHistoryCheckpoint,'policyKey'|'entries'|'annualBook'|'archives'|'bootstrapProfessionalEstimates'|'administration'|'fixedOpeningRosters'|'administrativeDecisions'|'entryPayBeforeRoster'|'budget'|'prospects'>&{expansionCompleted?:import('./expansion-transition').USExpansionCompletion;completedSeasons?:USCompletedSeason[];historicalLottery?:import('./historical-lottery').USHistoricalLotteryBook;internationalAllocations?:import('./international-pools').USInternationalAllocation[];rule5History?:import('./rule5-session').USRule5Session[];winterQO?:import('./qualifying-offers').USQOSession[];liveWinters?:import('./live-season-opening').USCompletedWinter[];playingMarkets?:import('./completed-playing-market').USCompletedPlayingMarket[]};

/** Only scenarios with portable source mechanics belong here; Korean historical/geographical scenarios do not. */
export const US_SCENARIOS=['sandbox','past','recession','unpopular','ward','rescue','fantasy'] as const;
export type USScenario=typeof US_SCENARIOS[number];
export interface USSetup {
 foundingYear:number;scenario:USScenario;profile:USFinanceProfile;entry:'immediate'|'afterMinors';
 /** Explicit new-game financial scenario opt-in; absence preserves legacy money. */
 scenarioRulesVersion?:1;
 expansion:[ExpansionLocation,ExpansionLocation];
 calendars:Record<USLevel,USCalendarPlan>;
 waiverCalendar?:import('./waiver-calendar').USWaiverCalendar;
 openingRosterLeadDays?:import('./opening-calendar').USOpeningRosterLeadDays;
}
interface USGameBase {
 mode:'us';schema:1;seed:string;year:number;userClub:string;clubs:NamedUSClub[];setup:USSetup;
 records?:USProgressionRecords;
 /** The date of an actionable event can precede that day's fixture. */
 date?:string;
 recruitment?:USRecruitmentCalendar;
 winter?:import('./live-winter').USLiveWinter;
 freeAgency?:import('./in-season-market').USPlayingFreeAgency;
}
export type USSeasonData=Omit<USSeason,'seed'|'year'|'clubs'|'players'|'reserve40'>&{participatingClubs?:string[]};
export type USPlayingPhase='foundingSeason'|'preparation'|'regular';
type USActiveGame={[Phase in USPlayingPhase]:USGameBase&{phase:Phase;personnel:USPersonnel;season:USSeasonData}}[USPlayingPhase];
export interface USWinterContext {
 offseason:USOffseasonSession;previousPhase:USPlayingPhase;closingSeason:USSeasonData;
 closingContracts:USPersonnel['contracts'];placements:Record<string,USLevel|'Reserve'>;
}
export type USGameState=
 |(USGameBase&{phase:'setup'})
 |(USGameBase&{phase:'history';history:USHistoryCheckpoint})
 |(USGameBase&{phase:'expansion';personnel:USPersonnel;expansion:USExpansionSession;winterContext?:USWinterContext})
 |(USGameBase&{phase:'offseason';personnel:USPersonnel;records:USProgressionRecords;offseason:USOffseasonSession;previousPhase:USPlayingPhase;date:string;closingSeason:USSeasonData;closingContracts:USPersonnel['contracts'];placements:Record<string,USLevel|'Reserve'>})
 |USActiveGame;
export type USPlayingState=Extract<USGameState,{season:USSeasonData}>;
export function usSeasonView(s:USPlayingState):USSeason {
 const {participatingClubs,...season}=s.season;
 return {...season,seed:s.seed,year:s.year,clubs:participatingClubs?s.clubs.filter(c=>participatingClubs.includes(c.id)):s.clubs,players:s.personnel.players,reserve40:s.personnel.reserve40};
}
export function usSeasonData(s:USSeason):USSeasonData {
 const {seed:_seed,year:_year,clubs,players:_players,reserve40:_reserve,...data}=s;return {...data,participatingClubs:clubs.map(c=>c.id)};
}
