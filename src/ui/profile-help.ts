import { getDisplayLocale as getLocale } from '../i18n';
import { requireNpbDraftPolicy } from '../league/profile-draft';
import { weatherMessage } from '../league/weather-messages';
/** Japanese-profile help consumes existing policy data; it never supplies simulation defaults. */
import { t } from '../i18n';
import type { Decision } from '../league/state';
import { expansionTerms, leagueProfile, rules } from '../rules/profile';
import { TRAINING } from '../league/tuning';
import { framingWeight } from '../league/board';
import { money } from './format';
import { npbText } from './profile-copy';

type Topic = 'roster' | 'salary' | 'fa' | 'compensation' | 'foreign' | 'draft' | 'expansion' | 'retention' | 'activeDraft'
  | 'trainingProgram' | 'postRoster' | 'development' | 'posting' | 'season' | 'calendar' | 'finance' | 'national' | 'waiver' | 'controls' | 'preparation' | 'umpiring';
export type ProfileHelp = { title: string; body: string[] };
export function npbHelp(topic: Topic): ProfileHelp {
  const profile = leagueProfile(), rule = rules(), registration = profile.registration!, contracts = profile.contracts!, expansion = expansionTerms();
  const values: Record<string, string | number> = {};
  if (topic === 'roster') Object.assign(values, { owned: rule.league.rosterLimit, registered: rule.league.firstTeam.registered, active: rule.league.firstTeam.active, wait: registration.deregistrationDays });
  if (topic === 'salary') Object.assign(values, { regular: money(rule.minimumSalary.at(-1)!.amount), development: money(contracts.salary.developmentMinimum),
    firstTeam: money(contracts.salary.firstTeamSupplement!.annualMinimum), divisor: contracts.salary.firstTeamSupplement!.divisor,
    threshold: money(contracts.salary.reduction.threshold), low: contracts.salary.reduction.atOrBelow * 100, high: contracts.salary.reduction.above * 100 });
  if (topic === 'fa') Object.assign(values, { days: rule.freeAgency.daysPerSeason, high: rule.freeAgency.seasonsHighSchool,
    college: rule.freeAgency.seasonsCollege, overseas: rule.freeAgency.seasonsOverseas, repeat: rule.freeAgency.seasonsToRequalify, entry: contracts.fa.collegeEntryFrom });
  if (topic === 'compensation') {
    const comp = rule.freeAgency.compensation!;
    Object.assign(values, { aRank: rule.freeAgency.grade!.clubTop[0], aNext: rule.freeAgency.grade!.clubTop[0] + 1,
      bRank: rule.freeAgency.grade!.clubTop[1], protected: comp.A.protected!, aPlayer: comp.A.withPlayer! * 100, aCash: comp.A.cashOnly * 100,
      bPlayer: comp.B.withPlayer! * 100, bCash: comp.B.cashOnly * 100, repeat: contracts.fa.repeatCompensationMultiplier * 100 });
  }
  if (topic === 'foreign') { const f = registration.foreign; Object.assign(values, { registered: f.registered, bench: f.game,
    registeredRole: f.registeredPerRole, benchRole: f.gamePerRole, seasons: expansion.benefitSeasons, expansion: f.expansionRegistered }); }
  if (topic === 'expansion') Object.assign(values, { protected: expansion.specialDraft.protected, entryFee: money(expansion.entryFee), deposit: money(expansion.deposit), developmentFund: money(expansion.developmentFund.min) });
  if (topic === 'activeDraft') Object.assign(values, { base: money(requireNpbDraftPolicy().active.regularSalaryMaximum), exception: money(requireNpbDraftPolicy().active.exceptionSalaryMaximum) });
  if (topic === 'development') Object.assign(values, { from: registration.development.registerFrom, through: registration.development.registerThrough });
  if (topic === 'posting') Object.assign(values, { open: profile.postingMarket!.application.opening, close: profile.postingMarket!.application.closing, days: rule.posting!.windowDays });
  if (topic === 'postRoster') Object.assign(values, { league: registration.postseason.leagueSeriesRegistered, final: registration.postseason.championshipRegistered, active: rule.league.postseasonEntry.active });
  if (topic === 'season') values.games = rule.league.gamesPerClub;
  if (topic === 'umpiring') values.framing = framingWeight(2026);
  return { title: npbText(`${topic}Title`), body: [npbText(`${topic}Body`, values)] };
}
export function npbTrainingHelp(): ProfileHelp { return { title: npbText('personalTraining'), body: [npbText('personalTrainingHelp', { seasonMax: TRAINING.seasonMax, winterMax: TRAINING.winterMax }), npbText('trainingModel')] }; }
export const npbHelpRows = (topics: Topic[]): [string, string][] => topics.map((topic) => { const help = npbHelp(topic); return [help.title, help.body.join(' ')]; });
export const npbGlossary = (): [string, string][] => [
  ['WAR', t('ui.manual.gLOSSARY.9faec22e')], ['wRC+', t('ui.manual.gLOSSARY.ba2a3993')],
  ['OPS', t('ui.manual.gLOSSARY.25338277')], ['FIP', t('ui.manual.gLOSSARY.05546b18')], ['QS', t('ui.manual.gLOSSARY.9603d846')],
  ...npbHelpRows(['roster', 'postRoster', 'salary', 'fa', 'compensation', 'foreign', 'draft', 'expansion', 'retention', 'activeDraft', 'development', 'posting', 'season', 'calendar', 'finance', 'waiver', 'national', 'umpiring']),
  [npbText('personalTraining'), npbTrainingHelp().body.join(' ')], [npbText('awardTitle'), npbText('rookieAwardModel')],
  [weatherMessage('weatherTitle', {}, getLocale()), [weatherMessage('weatherModel', {}, getLocale()), weatherMessage('geometryModel', {}, getLocale())].join(' ')],
];
export const npbYear = () => npbHelpRows(['preparation', 'season', 'draft', 'calendar', 'retention']);
export const npbScreens = () => npbHelpRows(['controls', 'roster', 'finance', 'draft', 'national']);
export const npbFaq = (): [string, string][] => [[npbText('manualModel'), npbText('manualIntro')], [npbText('awardTitle'), npbText('rookieAwardModel')], [npbText('personalTraining'), npbText('trainingModel')]];

const DECISIONS: Partial<Record<Decision['kind'], Topic>> = {
  tryout: 'preparation', draftPick: 'draft', rookieBonus: 'draft', development: 'development', developmentRights: 'development',
  salaries: 'salary', faOptions: 'fa', faRound: 'fa', faProtect: 'compensation', faCompensation: 'compensation',
  specialDraft: 'expansion', rivalProtect: 'expansion', secondSubmit: 'activeDraft', secondPick: 'activeDraft', foreign: 'foreign', foreignRenew: 'foreign',
  posting: 'posting', roster: 'roster', postEntry: 'postRoster', released: 'waiver', returnee: 'fa', national: 'national',
  devFall: 'trainingProgram', devAbl: 'trainingProgram', wrapUp: 'trainingProgram', camp: 'trainingProgram', staff: 'finance', sponsor: 'finance',
  retire: 'controls', scandal: 'controls', dispute: 'finance', meddle: 'controls', fantasyPick: 'draft',
};
export const npbDecisionTips = (): [Decision['kind'], ProfileHelp][] => Object.entries(DECISIONS).map(([kind, topic]) => [kind as Decision['kind'], npbHelp(topic)]);
export function npbDecisionTip(kind: Decision['kind']): ProfileHelp | null { const topic = DECISIONS[kind]; const tip = topic ? npbHelp(topic) : null;
  return kind === 'roster' && tip ? { ...tip, body: [...tip.body, ...npbHelp('retention').body] } : tip; }

const GUIDES: Record<string, Topic> = { welcome: 'preparation', decisions: 'controls', winter: 'calendar', lastWinter: 'retention',
  foundingSeason: 'preparation', seasonEnd: 'season', futures: 'preparation', futuresMid: 'preparation', 'tab-club': 'roster',
  'tab-market': 'waiver', 'club-squad': 'roster', 'club-lineup': 'roster', 'club-office': 'finance', 'tab-draft': 'draft', graduate: 'season' };
export function npbGuide(id: string): ProfileHelp | null {
  if (id === 'club-training') return npbTrainingHelp();
  return GUIDES[id] ? npbHelp(GUIDES[id]!) : null;
}
