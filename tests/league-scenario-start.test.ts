import {afterEach,expect,it} from 'vitest';
import {loadSave} from './helpers';
import {setEra} from '../src/league/era';
import {takeOver,careerCandidates} from '../src/league/takeover';
import {leagueScenario} from '../src/content/scenarios/catalog';
import {stateProblem} from '../src/save/check';
import {applyCareerBudget,careerSigningBan,careerDevelopmentCap} from '../src/league/league-scenario-effects';
import {scoreCareerSeason} from '../src/league/league-scenario-medals';
import type {ExpansionSettings} from '../src/league/state';
const base=()=>{const s=loadSave('2.0.84');s.user=null;s.pending=null;setEra(s);return s;};
const settings=(id:string,club:string):ExpansionSettings=>({start:'takeover',takeoverClub:club,leagueScenario:id,name:'',short:'',color:'#0f6e8c',cityId:'ulsan',parentType:'midsize',parentName:'',stadium:'existing',promotion:'immediate',difficulty:'normal',scenario:null});
afterEach(()=>setEra(null));
it('appoints an existing GM without changing any player, contract, park, roster or club count',()=>{
 const s=base(),target=careerCandidates(s,leagueScenario('takeoverFree')!)[0]!;
 const before=JSON.stringify({players:s.players,teams:s.teams,rosters:s.rosters,schedule:s.schedule});
 takeOver(s,settings('takeoverFree',target));
 expect(s.user!.teamId).toBe(target);expect(s.user!.managementSince).toBe(s.year);
 expect(JSON.stringify({players:s.players,teams:s.teams,rosters:s.rosters,schedule:s.schedule})).toBe(before);
 expect(s.user!.ledger).toEqual([]);expect(s.pending).toBeNull();expect(stateProblem(s)).toBeNull();
 const roundtrip=JSON.parse(JSON.stringify(s));expect(stateProblem(roundtrip)).toBeNull();expect(roundtrip.user.leagueScenario.id).toBe('takeoverFree');
 expect(()=>takeOver(s,settings('takeoverFree',target))).toThrow();
});
it('rejects a club outside the selected challenge before mutation',()=>{
 const s=base(),before=JSON.stringify(s);
 expect(()=>takeOver(s,settings('kboBusan','kia'))).toThrow();expect(JSON.stringify(s)).toBe(before);
 takeOver(s,settings('kboBusan','lotte'));expect(s.user!.teamId).toBe('lotte');
});
it('keeps salary cap and zero support through budget recalculation',()=>{
 const s=base(),def=leagueScenario('takeoverSmallMarket')!,id=careerCandidates(s,def)[0]!;
 takeOver(s,settings(def.id,id));const limit=s.user!.payrollBudget;s.user!.payrollBudget*=2;applyCareerBudget(s);expect(s.user!.payrollBudget).toBe(limit);
 s.user!.leagueScenario!.id='kboSponsor';s.user!.support=100;applyCareerBudget(s);expect(s.user!.support).toBe(0);
 s.user!.leagueScenario!.id='npbIkusei';expect(careerSigningBan(s,id,s.year+2)).toBe(true);expect(careerSigningBan(s,id,s.year+3)).toBe(false);expect(careerDevelopmentCap(s,id,30)).toBe(45);
});
it('scores only actual post-appointment seasons and persists a medal once',()=>{
 const s=base(),h=s.history.at(-1)!;s.year=h.year;
 const id=h.champion!;takeOver(s,settings('takeoverRebuild',careerCandidates(s,leagueScenario('takeoverRebuild')!)[0]!));
 const me=s.user!.teamId;h.champion=me;scoreCareerSeason(s,h.year);expect(s.user!.scenario?.medal).toBe('gold');
 const count=s.user!.leagueScenario!.seasons.length;scoreCareerSeason(s,h.year);expect(s.user!.leagueScenario!.seasons).toHaveLength(count);
 expect(id).toBeTruthy();
});
