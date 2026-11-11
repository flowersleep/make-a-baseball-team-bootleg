import {foreignCareerEra} from './era';
import { ruleUnavailable } from '../rules/access';
import { rules, leagueFeatures, leagueProfile } from '../rules/profile';
import { k as __i18n_k } from '../i18n/index';
/* 1.9.7 (the user's request): in a league that plays history (the 1982 legacy start), what the game offers comes when
   the KBO had it — a private training trip abroad, a non-FA multi-year deal, a draft pick in a trade, the draft
   combine, a naming-rights owner, the newer ballpark facilities. The years are the KBO's firsts as far as found, else
   game assumptions (RULES.md §9). Every other game has everything from the start. */
import { playsHistory } from './era';
import { rulesFor } from '../rules/history';

export type Feature = 'trip' | 'extension' | 'pickTrade' | 'combine' | 'namingRights' | 'premium' | 'scoreboard' | 'analytics' | 'futuresPark' | 'tempForeign' | 'foreignCap' | 'faGrades' | 'asiaSeries' | 'fallLeague' | 'abl' | 'campAbroad';

/** The first season each is there in a history game. */
export { KBO_FEATURE_FROM as FEATURE_FROM } from '../rules/profiles/kbo-features';

/** Whether `feature` is there in `year` (always, unless the league plays history). */
export const featureAvailable = (feature: Feature) =>
  leagueProfile().disabledFeatures?.includes(feature) ? false :
  feature === 'asiaSeries' ? leagueFeatures().asiaSeries :
  feature === 'faGrades' ? !!rules().freeAgency.grade :
  feature === 'foreignCap' || feature === 'tempForeign' ? !!rules().foreign : true;
export const featureOpen = (feature: Feature, year: number) => featureAvailable(feature) && (!(playsHistory()||foreignCareerEra()) || year >= leagueProfile().featureYears[feature]);

/** Why it cannot be used yet, or null. */
export const featureClosed = (feature: Feature, year: number): string | null => (!featureAvailable(feature) ? ruleUnavailable() : featureOpen(feature, year) ? null : __i18n_k("league.features.text.22c45d53", { year: leagueProfile().featureYears[feature] }));

/** 2.0.50: development contracts (육성선수; 신고선수 until 2014) in `season` — in a league that plays history from 2005
    (rules/history.ts), the KBO's year; every other game always (its made-up past included). */
export const developmentOpen = (season: number) => !!rules().development && (!(playsHistory()||foreignCareerEra()) || rulesFor(season).development);
/** Why there are none yet, or null. */
export const developmentClosed = (season: number): string | null => (!rules().development ? ruleUnavailable() : developmentOpen(season) ? null : __i18n_k("league.features.text.22c45d53", { year: 2005 }));
/** 2.0.50: foreign players at all in `season` (a league that plays history: from 1998). */
export const foreignOpen = (season: number) => !!rules().foreign && (!playsHistory() || rulesFor(season).foreign.hold > 0);
/** Why there are none yet, or null. */
export const foreignClosed = (season: number): string | null => (!rules().foreign ? ruleUnavailable() : foreignOpen(season) ? null : __i18n_k("league.features.text.22c45d53", { year: 1998 }));
/** 2.0.50: the salary cap in `season` (a league that plays history: from 2023). */
export const salaryCapOn = (season: number) => !!rules().salaryCap && (!playsHistory() || rulesFor(season).salaryCap);
/** 2.0.50: why there can be no development foreign players (devforeign.ts) in `season` yet — no foreign players, or
    no development contracts — or null. */
export const devForeignClosed = (season: number) => foreignClosed(season) ?? developmentClosed(season);
