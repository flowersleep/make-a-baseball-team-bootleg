import {beforeEach,afterEach,expect,it} from 'vitest';
import {registerProfileForTest} from '../src/rules/profile';
import {MLB_PROFILE} from '../src/rules/profiles/mlb';
import {MLB_BASE_IDS} from '../src/rules/profiles/mlb-clubs';
import {mlbCareerAlignment,MLB_CAREER_AI} from '../src/rules/profiles/mlb-career-alignment';
import {mlbSchedulePlan} from '../src/rules/profiles/mlb-schedule';
import {mlbFarmSchedule} from '../src/rules/profiles/mlb-farm';
import {profileSchedule} from '../src/league/profile-schedule';
import {mlbDraftOrder} from '../src/rules/profiles/mlb-draft';
import {setEra} from '../src/league/era';
import {loadSave} from './helpers';
import {apply} from '../src/league/actions';
import {stateProblem} from '../src/save/check';
let remove:()=>void;beforeEach(()=>{remove=registerProfileForTest(MLB_PROFILE)});afterEach(()=>{remove();setEra(null)});
it('keeps exact 162/81 and 150/75 calendars for every 34-club scenario location',()=>{
 for(const cityId of ['portland','nashville','charlotte','salt-lake-city','montreal']){
  const assignments=mlbCareerAlignment({cityId,seed:'career-a',firstTeamYear:2027,userId:'new',companionId:'rival'});
  const ids=Object.keys(assignments.leagues);
  expect(ids).toHaveLength(34);expect(assignments.expansion!.established!.every(t=>t.cityId!==cityId)).toBe(true);
  const major=mlbSchedulePlan({teamIds:ids,year:2027,seed:'career-a',assignments});
  expect(major.leagues.map(l=>l.divisions.map(d=>d.length).sort())).toEqual([[4,4,4,5],[4,4,4,5]]);
  for(const [shape,count] of [[major,162],[mlbFarmSchedule(ids,2027,'career-a',assignments.farms),150]] as const){
   const games=profileSchedule(ids,2027,'career-a',shape);
   for(const id of ids){expect(games.filter(g=>g.home===id||g.away===id)).toHaveLength(count);expect(games.filter(g=>g.home===id)).toHaveLength(count/2);}
   const slots=new Set<string>();for(const g of games)for(const id of [g.home,g.away]){expect(slots.has(`${g.date}:${id}`)).toBe(false);slots.add(`${g.date}:${id}`);}
  }
  // The two established AI clubs can play their 32-club preparation season without moving divisions.
  expect(mlbSchedulePlan({teamIds:[...MLB_BASE_IDS,...MLB_CAREER_AI],year:2027,seed:'career-a',assignments}).games).toBe(162);
 }
});
it('retains six lottery selections and the same draft-slot rules after expansion',()=>{
 const baseOrder=Array.from({length:34},(_,i)=>`c${i}`),nonPlayoffOrder=baseOrder.slice(0,22);
 const result=mlbDraftOrder({seed:'34',baseOrder,nonPlayoffOrder});expect(result.picks).toHaveLength(680);expect(result.lottery.winners).toHaveLength(6);
 expect(mlbDraftOrder({seed:'first34',baseOrder,nonPlayoffOrder:baseOrder.slice(4,22),expansionPriority:baseOrder.slice(0,4)}).picks.slice(6,10).map(p=>p.teamId)).toEqual(baseOrder.slice(0,4));
});
it('creates two original-generator AI organizations with actual dated contracts and separate operating cash',()=>{
 const s=loadSave('mlb-mlb-2026-v5');setEra(s);
 apply(s,{kind:'toFounding'});
 apply(s,{kind:'found',settings:{name:'몬트리올 보야저스',short:'보야저스',color:'#0f6e8c',cityId:'montreal',parentType:'midsize',parentName:'몬트리올 그룹',stadium:'existing',promotion:'immediate',difficulty:'normal',scenario:null,leagueScenario:'mlbMontreal',financePlan:'standard'}});
 expect(s.teams).toHaveLength(34);expect(s.user!.leagueScenario!.id).toBe('mlbMontreal');
 for(const id of MLB_CAREER_AI){
  const players=Object.values(s.players).filter(p=>p.teamId===id&&p.status==='active');expect(players).toHaveLength(175);expect(s.majorRoster!.reserve[id]).toHaveLength(40);
  expect(s.rosters[id]!.active).toHaveLength(0);
  expect(players.every(p=>p.contract?.major?.signedOn===s.profileCalendar!.date)).toBe(true);
  expect(s.profileCash!.cash.clubs[id]!.opening.amountCents).toBe(7_000_000_000);
 }
 expect(stateProblem(s)).toBeNull();expect(stateProblem(JSON.parse(JSON.stringify(s)))).toBeNull();
},180_000);
