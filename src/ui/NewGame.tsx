import {mlbCareerAlignment} from '../rules/profiles/mlb-career-alignment';
import {leagueScenario,scenarioClubName} from '../content/scenarios/catalog';
import { CareerSetup } from './setup/CareerSetup';
import { hasProfileBoard } from '../league/profile-board-meeting';
import { Icon } from '../presentation/Icon';
import { DifficultyStars } from '../presentation/DifficultyStars';
import { fictionalText } from '../presentation/fictional-labels';
import { getLocale,t } from '../i18n/index';
import { display as __i18n_display, displayText as __i18n_displayText } from '../i18n/index';
import { profileFoundingT as __i18n_t, profileFoundingK as __i18n_k, profileFoundingRisks as foundingRisks } from './profile-founding-ui';
import { useMemo, useState } from 'preact/hooks';
import { accentStyle } from './display';
import { useDark, useUi } from './useDisplay';
import { NextNewGame } from './next/NewGame';
import { CITIES, candidateCities, cityById, REAL_CLUB_CITIES, type City } from '../club/cities';
import { boardRulesAvailable, profileOf, type LeagueId } from '../rules/profile';
import { RIVAL_ID } from '../league/rival';
import { EXPANSION_ID } from '../league/expansion';
import type { FoundingFinancePlan } from '../rules/founding';
import { MLB_CITY_LABELS } from '../rules/profiles/mlb-cities';
import { MlbAlignmentPreview, mlbSelectionText, mlbCityNote } from './mlb-selection';
import { NPB_CITY_LABELS } from '../rules/profiles/npb-cities';
import { selectionText } from './profile-selection';
import { profileSettingsText } from './profile-settings';
import { NORTH_CITIES } from '../league/north';
import { scenarioDef, withScenario, type ScenarioId } from '../league/scenarios';
import { foundingScenarioChoices, profileMedalConditions as medalConditions } from './profile-scenarios';
import { readClears } from './clears';
import { LEGACY_TAKEN_CITIES } from '../league/legacy1982';
import { setEra, startYear } from '../league/era';
import { PARENT_COMPANY_TYPES, type ParentCompanyType } from '../club/types';
import { existingTeams } from '../league/clubs';
import { budgetFor, difficultyStars, STADIUM_PLANS } from '../league/expansion';
import type { Difficulty, ExpansionSettings, Promotion, TwelveSetting } from '../league/state';
import { money } from './format';
import { TwelveSettingField } from './Twelve';
import { DIFFICULTY_LABEL, DIFFICULTY_NOTE } from './Settings';

export const COLORS = ['#0f6e8c', '#1b7f5a', '#6b3fa0', '#c2572b', '#2f4858', '#b3261e', '#0b5394', '#8a6d1d'];
/** The existing clubs' short names, as a new league has them (renamed later in the settings, if at all). */
export const takenClubNames = () => existingTeams().map((t) => t.short);

type Stadium = ExpansionSettings['stadium'];

interface Props {
  leagueId?: LeagueId;
  seed: string;
  busy: string | null;
  onFound: (settings: ExpansionSettings, seed: string) => void;
  onSpectate: (seed: string) => void;
  onPrepare: (seed: string, era: number) => Promise<import('../league/state').LeagueState>;
  onTakeover: (state: import('../league/state').LeagueState, settings: ExpansionSettings) => void;
}

const LOCK_LABEL: Record<string, string> = { cityId: __i18n_k("ui.newGame.lOCK_LABEL.cityId.e9211ac8"), parentType: __i18n_k("ui.newGame.lOCK_LABEL.parentType.8611634e"), parentName: __i18n_k("ui.newGame.lOCK_LABEL.parentName.0cfd0aa8"), name: __i18n_k("ui.newGame.lOCK_LABEL.name.3417788b"), short: __i18n_k("ui.newGame.lOCK_LABEL.short.7d2842b0"), difficulty: __i18n_k("ui.newGame.lOCK_LABEL.difficulty.e8ee93fa"), firing: __i18n_k("ui.newGame.lOCK_LABEL.firing.511fefbd"), promotion: __i18n_k("ui.newGame.lOCK_LABEL.promotion.c2eea1df"), stadium: __i18n_k("ui.newGame.lOCK_LABEL.stadium.5b164a3b"), tutorial: __i18n_k("ui.newGame.lOCK_LABEL.tutorial.aae32f40"), autoPrep: __i18n_k("ui.newGame.lOCK_LABEL.autoPrep.b506f73a"), color: __i18n_t("ui.newGame.text.4b828e65") };

/** The recommended first game (1.5.0): a big parent, the existing ballpark, a futures year with the guide. */
export const NICKNAMES = [__i18n_k("ui.newGame.nICKNAMES.9a844dcf"), __i18n_k("ui.newGame.nICKNAMES.54445580"), __i18n_k("ui.newGame.nICKNAMES.ebdf4f1b"), __i18n_k("ui.newGame.nICKNAMES.2ac748b1")];
export function recommended(cityId: string, cityName: string, color: string, name: string, short: string, parentName: string, leagueId: LeagueId = 'kbo'): ExpansionSettings {
  const nick = leagueId === 'kbo' ? NICKNAMES[Math.abs([...cityName].reduce((a, c) => a + c.charCodeAt(0), 0)) % NICKNAMES.length]! : selectionText('defaultNickname', {}, 'ko');
  return {
    name: name.trim() || `${cityName} ${nick}`,
    short: short.trim() || cityName.slice(0, 4),
    color,
    cityId,
    parentType: 'conglomerate',
    parentName: parentName.trim() || (leagueId === 'kbo' ? __i18n_k("ui.newGame.recommended.parentName.9d3feeed", { cityName: cityName }) : selectionText('defaultCompany', {city: cityName}, 'ko')),
    stadium: 'existing',
    promotion: 'afterFutures',
    difficulty: 'normal',
    scenario: null,
    tutorial: true,
  };
}

/** 2.0.62: the founding form's state and what follows from it, for the legacy page and the new one alike. */
export function useFoundingForm(initialSeed: string, leagueId: LeagueId = 'kbo') {
  const profile = profileOf(leagueId);
  const boardAvailable = boardRulesAvailable({ league: leagueId }) || hasProfileBoard({ league: leagueId });
  const policy = profile.founding;
  const scenarios = foundingScenarioChoices(leagueId);
  setEra({league: leagueId});
  const initialCity = policy?.cities()[0]?.id ?? 'ulsan';
  const dark = useDark();
  // 2.0.42: the scenarios this browser has cleared (clears.ts).
  const [clears] = useState(readClears);
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [color, setColor] = useState(COLORS[0]!);
  const [cityId, setCityId] = useState(initialCity);
  const [majorLeague, setMajorLeague] = useState(policy?.leagues[0] ?? '');
  const [farmGroup, setFarmGroup] = useState(policy?.expansionFarmGroups[0] ?? '');
  const [financePlan, setFinancePlan] = useState<FoundingFinancePlan>('standard');
  const [parentType, setParentType] = useState<ParentCompanyType>('conglomerate');
  const [parentName, setParentName] = useState('');
  const [stadium, setStadium] = useState<Stadium>('existing');
  // 1.5.0: when the club reaches the first team and whether the guide comes along are two choices (they were one
  // game mode from V0.7.5 to 1.4); a third hands the decisions before the debut to the scouts.
  const [promotion, setPromotion] = useState<Promotion>('afterFutures');
  const [guide, setGuide] = useState(true);
  const [autoPrep, setAutoPrep] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [firing, setFiring] = useState(false);
  // 1.9.9: the board changes the rules by vote; null follows the default (the sandbox and the legacy start).
  const [board, setBoard] = useState<boolean | null>(null);
  const [seed, setSeed] = useState(initialSeed);
  const [twelve, setTwelve] = useState<TwelveSetting>({ mode: 'off' });
  // 1.6.0: a scenario sets some of the conditions (and locks some of them).
  const [scenario, setScenario] = useState<ScenarioId | null>(null);
  const [contentScenario,setContentScenario]=useState<string|null>(null);
  const contentDef=contentScenario?leagueScenario(contentScenario):null;
  const def = scenarios.find((choice)=>choice.id===scenario) ?? null;
  const locked = new Set<string>(def?.locked ?? []);
  if(contentDef?.id==='npbRealignment')for(const field of ['promotion','stadium'])locked.add(field);
  const pickScenario = (id: ScenarioId | null) => {
    setContentScenario(null);
    if(!candidateCities().some(c=>c.id===cityId))setCityId(initialCity);
    const before = def?.fixed;
    // What the last scenario named goes with it.
    if (before?.name) setName('');
    if (before?.short) setShort('');
    if (before?.parentName) setParentName('');
    if (id && !scenarios.some((x) => x.id === id)) return;
    if (before?.cityId && !candidateCities().some((c) => c.id === before.cityId) && !REAL_CLUB_CITIES.some((c) => c.id === before.cityId)) setCityId(initialCity);
    // Its other conditions go back to where a new form starts.
    if (before?.parentType) setParentType('conglomerate');
    if (before?.difficulty) setDifficulty('normal');
    if (before?.firing != null) setFiring(false);
    if (before?.promotion) setPromotion('afterFutures');
    if (before?.tutorial != null) setGuide(true);
    if (before?.autoPrep != null) setAutoPrep(false);
    setScenario(id);
    const f = scenarioDef(id)?.fixed;
    if (!f) return;
    if (f.cityId) setCityId(f.cityId);
    if (f.parentType) setParentType(f.parentType);
    if (f.parentName) setParentName(f.parentName);
    if (f.name) setName(f.name);
    if (f.short) setShort(f.short);
    if (f.color) setColor(f.color);
    if (f.stadium) setStadium(f.stadium);
    if (f.promotion) setPromotion(f.promotion);
    if (f.difficulty) setDifficulty(f.difficulty);
    if (f.firing != null) setFiring(f.firing);
    if (f.tutorial != null) setGuide(f.tutorial);
    if (f.autoPrep != null) setAutoPrep(f.autoPrep);
  };
  setEra({league: leagueId, era: contentDef?.year ? contentDef.year-2026 : def?.era ?? 0});
  const city = cityById(cityId)!;
  const cityLabel = (value: City, field: 'name' | 'stadium' = 'name') => (leagueId === 'npb' ? NPB_CITY_LABELS : leagueId === 'mlb' ? MLB_CITY_LABELS : {})[value.id]?.[field][getLocale()] ?? (value.id==='montreal'?t(field==='name'?'port.content.scenario.city.montreal':'port.content.scenario.city.montrealPark'):__i18n_displayText(field === 'name' ? value.name : value.stadium.name));
  // 1.9.2: the north's scenarios found the club in one of the north's cities.
  // 1.9.5: the legacy start leaves out the cities of the clubs history founds later (전주 — 쌍방울).
  const contentCities=contentDef?.start.kind==='found'?contentDef.start.city:undefined;
  const cities = contentCities ? (Array.isArray(contentCities)?contentCities:[contentCities]).map(id=>cityById(id==='saltLake'?'salt-lake-city':id)!).filter(Boolean) : locked.has('cityId') ? [city] : def?.north ? NORTH_CITIES : def?.legacy ? CITIES.filter((c) => !LEGACY_TAKEN_CITIES.includes(c.id)) : candidateCities();
  // 2.0.22: the homes of the clubs already in the league too (not in a legacy or northern start).
  const shared = policy || locked.has('cityId') || def?.north || def?.legacy ? [] : REAL_CLUB_CITIES;
  // The twelfth club comes once ours is in the first team.
  // 1.6.0: 「백 투 더 패스트」 founds the club ten years earlier.
  // The page has no league yet: the calendar follows the scenario picked (the ballpark years and the risks too).
  setEra({league: leagueId, era: contentDef?.year ? contentDef.year-2026 : def?.era ?? 0});
  const y0 = startYear();
  const twelveFrom = contentDef?.id==='npbRealignment'?y0:promotion === 'immediate' ? y0 + 1 : y0 + 2;
  const assignmentPreview = useMemo(() => (contentDef?.id==='mlbExpansion'||contentDef?.id==='mlbMontreal'?mlbCareerAlignment:policy?.resolveAssignments)?.({cityId, seed:seed.trim() || initialSeed, firstTeamYear:twelveFrom, userId:EXPANSION_ID, companionId:RIVAL_ID}), [policy, cityId, seed, initialSeed, twelveFrom,contentDef]);
  const fundingPending = policy?.entryFeeFunding === 'pending';
  const twelveSetting: TwelveSetting = twelve.mode === 'year' ? { mode: 'year', year: Math.max(twelveFrom, twelve.year ?? twelveFrom + 2) } : twelve;

  const settings: ExpansionSettings = withScenario({
    name,
    short,
    color,
    cityId,
    // 1.9.7: no naming-rights club before 2008 (features.ts), so not in the legacy start.
    parentType: def?.legacy && parentType === 'namingRights' ? 'conglomerate' : parentType,
    parentName,
    stadium,
    promotion,
    difficulty,
    scenario: null,
    ...(contentScenario?{leagueScenario:contentScenario,start:'found' as const}:{}),
    ...(firing ? { firing } : {}),
    ...(boardAvailable && (board ?? (!firing || !!def?.legacy)) ? { board: true } : {}),
    ...(guide ? { tutorial: true } : {}),
    ...(autoPrep ? { autoPrep: true } : {}),
    ...(!policy?.simultaneousCompanion && twelveSetting.mode !== 'off' ? { twelve: twelveSetting } : {}),
    ...(policy ? {profileAssignment: {league: assignmentPreview?.leagues[EXPANSION_ID] ?? majorLeague, farmGroup: assignmentPreview?.farms[EXPANSION_ID] ?? farmGroup}} : {}),
    ...(policy?.budgetPlans ? {financePlan} : {}),
  }, scenario);
  const b = budgetFor(settings);

  const pickContentScenario=(id:string)=>{
    const next=leagueScenario(id);setContentScenario(id);
    if(next?.start.kind==='found'){
      const cities=next.start.city;const target=Array.isArray(cities)?cities[0]:cities;
      if(target)setCityId(target==='saltLake'?'salt-lake-city':target);
      if(next.start.club){setName(scenarioClubName(next.start.club));setShort(scenarioClubName(next.start.club,'short'));}
      if(id==='npbRealignment'){setPromotion('immediate');setStadium('existing');}
    }
  };
  const stars = difficultyStars(settings);
  const problems = [
    !name.trim() && __i18n_k("ui.newGame.newGame.problems.55d8035e"),
    name.trim().length > 12 && __i18n_k("ui.newGame.newGame.problems.a750915c"),
    !short.trim() && __i18n_k("ui.newGame.newGame.problems.3d9fbf16"),
    short.trim().length > 4 && __i18n_k("ui.newGame.newGame.problems.5354cd82"),
    takenClubNames().includes(short.trim()) && __i18n_k("ui.newGame.newGame.problems.45ec712a"),
    leagueId !== 'kbo' && existingTeams().some((t) => t.name === name.trim()) && selectionText('nameDuplicate'),
    !parentName.trim() && __i18n_k("ui.newGame.newGame.problems.628ec02e"),
  ].filter(Boolean) as string[];

  return { contentScenario,contentDef,pickContentScenario,leagueId, policy, financePlan, setFinancePlan, assignmentPreview, fundingPending, boardAvailable, scenarios, majorLeague, setMajorLeague, farmGroup, setFarmGroup, cityLabel, dark, clears, name, setName, short, setShort, color, setColor, cityId, setCityId, parentType, setParentType, parentName, setParentName, stadium, setStadium, promotion, setPromotion, guide, setGuide, autoPrep, setAutoPrep, difficulty, setDifficulty, firing, setFiring, board, setBoard, seed, setSeed, twelve, setTwelve, scenario, def, locked, pickScenario, city, cities, shared, y0, twelveFrom, twelveSetting, settings, b, stars, problems };
}

export type FoundingForm = ReturnType<typeof useFoundingForm>;

/** Both founding layouts submit the same explicit league/farm assignment. */
export function ProfileAssignment({form: f}: {form: FoundingForm}) {
  if(f.contentDef?.id==='npbRealignment')return null;
  if (!f.policy) return null;
  if (f.assignmentPreview) return <MlbAlignmentPreview snapshot={f.assignmentPreview} userName={f.name.trim() || `${f.cityLabel(f.city)} ${selectionText('defaultNickname')}`} />;
  return <fieldset class="fields" data-profile-assignment={f.leagueId}>
    <legend>{selectionText('assignment')}</legend>
    <label>{selectionText('assignment')}<select data-profile-league value={f.majorLeague} onChange={(event) => f.setMajorLeague(event.currentTarget.value)}>
      {f.policy.leagues.map((id) => <option key={id} value={id}>{id === 'central' || id === 'pacific' ? selectionText(id) : id}</option>)}
    </select></label>
    <label>{selectionText('farmAssignment')}<select data-profile-farm value={f.farmGroup} onChange={(event) => f.setFarmGroup(event.currentTarget.value)}>
      {f.policy.expansionFarmGroups.map((id) => <option key={id} value={id}>{id === 'central' ? selectionText('centralFarm') : id === 'east' ? selectionText('east') : id}</option>)}
    </select></label>
    {f.policy.simultaneousCompanion && <p class="muted small">{selectionText('companion')}</p>}
  </fieldset>;
}

/** Operating-plan values come only from the selected profile; company flavour stays independent. */
export function ProfileBudgetPlans({form: f}: {form: FoundingForm}) {
  if (!f.policy?.budgetPlans) return null;
  return <fieldset class="fields" data-finance-plans>
    <legend>{mlbSelectionText('financePlan')}</legend>
    <div class="choice-grid">{(Object.keys(f.policy.budgetPlans) as FoundingFinancePlan[]).map((id) => {
      const budget = f.policy!.budgetPlans![id];
      return <button type="button" key={id} class="choice" data-finance-plan={id} aria-pressed={f.financePlan===id} onClick={()=>f.setFinancePlan(id)}>
        <strong>{mlbSelectionText(id)}</strong><span>{mlbSelectionText('financeValues',{fund:money(budget.fund),payroll:money(budget.payroll),support:money(budget.support)})}</span>
      </button>;
    })}</div>
    <p class="muted small">{mlbSelectionText('companyOnly')}</p>
  </fieldset>;
}

export function NewGame({seed: initialSeed, leagueId='kbo', ...props}: Props) {
  const form = useFoundingForm(initialSeed,leagueId);
  return <CareerSetup f={form} initialSeed={initialSeed} {...props}/>;
}
