import {it,expect} from 'vitest';
import {usRegularFixture,usSetupFixture} from './fixtures/us-game';
import {usSeasonView,usSeasonData} from '../src/leagues/us/state';
import {createUSSeason} from '../src/leagues/us/season';
import {advanceUSProgression} from '../src/leagues/us/progression';
import {isPitcher} from '../src/league/players';
import {playerYearService} from '../src/leagues/us/service-ledger';
import {createUSHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {makeUSSave} from '../src/leagues/us/save';
import {parseSave,serializeSave} from '../src/save/format';
import {selectedMajorContract} from '../src/leagues/us/personnel';
import {usRecruitmentFixture} from './fixtures/us-recruitment';

it('stops at the regular-season boundary before future recruitment can overtake an unopened postseason',()=>{
 const state=usRecruitmentFixture();
 const result=advanceUSProgression(state,{type:'regular',days:31});
 expect(result.date).toBe(state.date);expect(result.recruitment).toEqual(state.recruitment);
 if(!('season'in result))throw Error('Unexpected phase');
 expect(result.season.liveAdministration).toEqual(state.season.liveAdministration);
});

it('captures August eligibility before September recalls and preserves off-day service on resume',()=>{
 let state=usRegularFixture(),season=usSeasonView(state);
 for(const c of state.clubs){const org=season.organizations[c.id]!;season.reserve40[c.id]=[...org.MLB,...org.AAA.filter(id=>isPitcher(season.players[id]!)).slice(0,7),...org.AAA.filter(id=>!isPitcher(season.players[id]!)).slice(0,7)];}
 for(const ids of Object.values(season.reserve40))for(const id of ids){const selected=selectedMajorContract(state.personnel.contracts[id]!,state.personnel.careers[id]!,state.year);state.personnel.contracts[id]=selected.contract;state.personnel.careers[id]=selected.career;}
 season=createUSSeason({...season,schedule:[{id:'early',round:0,home:state.userClub,away:'us:cpu',level:'MLB',date:'2026-03-26'},{id:'late',round:1,home:'us:cpu',away:state.userClub,level:'MLB',date:'2026-09-02'}]});
 state.season=usSeasonData(season);const originalActive=new Set(season.organizations[state.userClub]!.MLB);
 const first=advanceUSProgression(state,{type:'regular',days:1});expect(first.phase).toBe('regular');
 const resumed=parseSave(serializeSave(makeUSSave(first))).snapshot!.state as typeof state;
 const next=advanceUSProgression(first,{type:'regular',days:1});expect(next).toEqual(advanceUSProgression(resumed,{type:'regular',days:1}));
 if(next.phase!=='regular')throw Error('Invalid phase');
 expect(next.season.postseasonEligibility?.cutoff).toBe('2026-08-31');expect(next.season.organizations[state.userClub]!.MLB).toHaveLength(28);
 const promoted=next.season.organizations[state.userClub]!.MLB.filter(id=>!originalActive.has(id));expect(promoted).toHaveLength(2);
 for(const id of promoted)expect(playerYearService(next.season.registration,id).majorDays).toBe(2);
 // September 1 promotion takes effect on the off-day, but never credits August.
 expect(next.season.registration.players[promoted[0]!]!.at(-2)?.through).toBe('2026-08-31');
 expect(state.season.next).toBe(0);
});

it('keeps an empty historical checkpoint in native save format and rejects mismatched worlds',()=>{
 const base=usSetupFixture(),history=createUSHistoryCheckpoint({seed:base.seed,foundingYear:base.year,clubs:base.clubs.slice(0,30),policyKey:'reviewed-history-policy'});
 const state={...base,phase:'history' as const,history};
 expect(parseSave(serializeSave(makeUSSave(state))).snapshot!.state).toEqual(state);
 history.seed='wrong';expect(()=>makeUSSave(state)).toThrow();
});
