import {startCareerEvents} from './league-scenario-events';
import {setGoals} from './parent';
/** New-career appointment. Does not run founding, draft players, or replace the club's books. */
import { k } from '../i18n';
import { leagueScenario, type LeagueScenario } from '../content/scenarios/catalog';
import { pickClubs, takeoverPackage } from '../content/scenarios/rules';
import { takeoverSnapshots } from './club-takeover';
import { profileOf } from '../rules/profile';
import { NPB_CLUBS } from '../rules/profiles/npb-clubs';
import { MLB_CLUBS } from '../rules/profiles/mlb-clubs';
import { CITIES, REAL_CLUB_CITIES } from '../club/cities';
import { budgetFor } from './expansion-budget';
import { baseSupport } from './parent';
import { profileCashToNative } from './profile-cash-book';
import { syncCampus } from './club-campus';
import type { ExpansionSettings, FacilityKind, LeagueState } from './state';

const cityKeys: Record<string, string> = { 'new york':'newYork', 'los angeles':'losAngeles' };
export function careerClubs(s: LeagueState) {
  return takeoverSnapshots(s).map(c => {
    const origin = [...NPB_CLUBS, ...MLB_CLUBS].find(t => t.id === c.id);
    const city = origin?.city.en.toLowerCase() ?? c.city;
    return {...c, city: cityKeys[city] ?? city,
      tenant: s.teams.find(t => t.id === c.id)?.stadium.ownership === 'municipalLease' || (s.league === 'npb' && city === 'tokyo' && c.id === 'npb-c05')};
  });
}
export function careerCandidates(s: LeagueState, def: LeagueScenario): string[] {
  return def.start.kind === 'takeover' ? pickClubs(def.start.pick, careerClubs(s), s.year) : [];
}
export function takeOver(s: LeagueState, settings: ExpansionSettings): void {
  if (s.user) throw Error(k('port.content.start.already'));
  const def = leagueScenario(settings.leagueScenario ?? 'takeoverFree');
  if (!def || !def.leagues.includes(s.league ?? 'kbo') || !careerCandidates(s, def).includes(settings.takeoverClub ?? '')) throw Error(k('port.content.start.noClub'));
  const team = s.teams.find(t => t.id === settings.takeoverClub)!;
  const clubs = careerClubs(s), snapshot = clubs.find(c => c.id === team.id)!;
  const pkg = takeoverPackage(def, snapshot, clubs);
  const profile = profileOf(s.league ?? 'kbo');
  const cityId = profile.travel?.clubLocations[team.id] ? `club:${team.id}` : [...CITIES,...REAL_CLUB_CITIES].find(c => c.name === team.region.split('·')[0])?.id ?? `club:${team.id}`;
  const adopted: ExpansionSettings = {...settings, start:'takeover', scenario:null, leagueScenario:def.id,
    name:team.name, short:team.short, color:team.color, cityId, parentType:team.parent?.type ?? 'midsize', parentName:team.parent?.name ?? team.name,
    stadium:'existing', promotion:'immediate'};
  delete adopted.twelve; delete adopted.profileAssignment;
  const saved = s.managedClubs?.[team.id]?.operations;
  const cash = s.profileCash?.cash.clubs[team.id];
  const fund = cash ? profileCashToNative(cash.balanceCents) : saved?.fund ?? budgetFor({...adopted, cityId:profile.founding?.cities()[0]?.id ?? 'ulsan'}).fund;
  const basePay = pkg.payroll.of === 'leagueAverage' ? clubs.reduce((n,c) => n+c.payroll,0)/clubs.length : snapshot.payroll;
  const payroll = Math.round(basePay * pkg.payroll.times);
  s.user = {...(saved ? structuredClone(saved) : {}), teamId:team.id, settings:adopted,
    fund:fund*pkg.fund, payrollBudget:payroll, takeoverPayrollBase:payroll,
    firstTeamYear:team.firstTeamFrom ?? s.year, managementSince:s.year, budgetScale:1,
    support:Math.round(baseSupport(adopted.parentType,adopted.financePlan)*pkg.support), trust:pkg.trust,
    ledger:saved ? structuredClone(saved.ledger) : [], facilities:saved?.facilities ?? pkg.facilities as Partial<Record<FacilityKind,number>>,
    industry:50, tutorialSeen:[], scenario:def.medals ? {status:'active'} : undefined,
    leagueScenario:{id:def.id, since:s.year, seasons:[], initialPayroll:payroll, events:[], developmentPlayers:Object.values(s.players).filter(p=>p.teamId===team.id&&p.contract?.kind==='development').map(p=>p.id)}};
  for(const [kind,level] of Object.entries(def.mods.facilities ?? {})) s.user.facilities![kind as FacilityKind] = Math.max(s.user.facilities?.[kind as FacilityKind] ?? 0,level);
  // Appointment is not a transaction. An inherited cash balance must not be counted as a second grant.
  s.user.settledAt = s.user.ledger.length;
  s.managedClubs ??= {};
  syncCampus(s);
  startCareerEvents(s);
  setGoals(s,s.year);
  if(s.user.goals)s.user.goals.rank=pkg.rankGoal;
}
