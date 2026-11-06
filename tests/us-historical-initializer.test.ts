import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {historicalDevelopmentAdditions,assignHistoricalOrganization} from '../src/leagues/us/historical-supply';
import {developUSWinter,sourceUSGrowthScale} from '../src/leagues/us/historical-development';
import {createUSHistoryCheckpoint,assertUSHistoryCheckpoint,advanceUSHistory,usHistoryYears} from '../src/leagues/us/historical-initializer';
import {createUSHistoricalRuntime,retainUSHistoricalReserve,US_HISTORY_POLICY_KEY} from '../src/leagues/us/historical-runtime';
import {createUSClubNames} from '../src/leagues/us/names';
import {isPitcher} from '../src/league/players';
import {emptyBat,emptyPit} from '../src/league/state';
import type {USSeason} from '../src/leagues/us/season';

const clubs=()=>createUSClubNames('history-test',[{id:'new-a',league:'A',division:'east',city:{ko:'새도시',en:'New City',ja:'新都市'}},{id:'new-b',league:'B',division:'west',city:{ko:'새도시',en:'New City',ja:'新都市'}}]).filter(c=>!['new-a','new-b'].includes(c.id));
it('moves twenty quick bootstrap years and eleven recorded years with the chosen founding year',()=>{
 expect(usHistoryYears(2026)).toEqual({bootstrapFrom:1995,bootstrapThrough:2014,recordedFrom:2015,recordedThrough:2025});
 expect(usHistoryYears(2000)).toEqual({bootstrapFrom:1969,bootstrapThrough:1988,recordedFrom:1989,recordedThrough:1999});
 expect(()=>usHistoryYears(31)).toThrow();
});
it('keeps S15 entrant dates and all source abilities while supplying exactly the accepted H1 vacancies',()=>{
 const first=historicalDevelopmentAdditions('history-h1',1995,'us:bal',[]),owned=first.map(x=>x.player);
 expect(owned).toHaveLength(175);expect(first.every(x=>x.player.proSince===1995&&x.entry.firstSignedOn.startsWith('1995-'))).toBe(true);
 const old=owned.slice(4),before=JSON.stringify(old),more=historicalDevelopmentAdditions('history-h1',1996,'us:bal',old);
 expect(more).toHaveLength(4);expect(JSON.stringify(old)).toBe(before);
 expect(new Set([...old,...more.map(x=>x.player)].map(p=>p.id)).size).toBe(175);
 expect(historicalDevelopmentAdditions('history-h1',1996,'us:bal',owned)).toEqual([]);
});
it('accommodates a source pitcher-to-hitter conversion below MLB without deleting an incumbent',()=>{
 const original=historicalDevelopmentAdditions('history-flex',1995,'us:bal',[]).map(x=>x.player);
 const replacement=developmentClass('history-flex-extra',1995,0).find(p=>!isPitcher(p)&&p.position!=='C')!;
 const drop=original.find(p=>isPitcher(p))!,players=[...original.filter(p=>p!==drop),replacement];
 const org=assignHistoricalOrganization(players);
 expect(Object.values(org).map(ids=>ids.length)).toEqual([26,28,28,30,30,33]);
 expect(new Set(Object.values(org).flat())).toEqual(new Set(players.map(p=>p.id)));
 expect(org.MLB.filter(id=>isPitcher(players.find(p=>p.id===id)!)).length).toBeLessThanOrEqual(13);
 for(const ids of Object.values(org))expect(ids.filter(id=>players.find(p=>p.id===id)!.position==='C').length).toBeGreaterThanOrEqual(2);
});
it('aggregates actual five-level repetitions only for the original growth formula, leaving careers unaltered',()=>{
 const p=developmentClass('history-growth',2026,0).find(p=>!isPitcher(p))!,before=JSON.stringify(p);
 const lines:USSeason['lines']={MLB:{},AAA:{},AA:{},'High-A':{},A:{},Rookie:{}};
 const bat=emptyBat();bat.pa=150;lines.AAA[p.id]={teamId:'us:bal',days:0,lost:0,bat,pit:null};lines.AA[p.id]={teamId:'us:bal',days:0,lost:0,bat:{...bat},pit:null};
 expect(sourceUSGrowthScale(p,2027,lines,0)).toBeCloseTo(0.83+0.3*0.8);
 expect(JSON.stringify(p)).toBe(before);
 const pitcher=developmentClass('history-growth',2026,0).find(isPitcher)!,pit=emptyPit();pit.outs=180;lines.Rookie[pitcher.id]={teamId:'us:bal',days:0,lost:0,bat:null,pit};
 expect(sourceUSGrowthScale(pitcher,2027,lines,0)).toBeCloseTo(0.83+0.3*0.8);
});
it('source winter is deterministic across JSON restore and cannot silently replace missing recorded growth facts',()=>{
 const p=developmentClass('history-winter',1995,0)[0]!;p.status='active';p.teamId='us:bal';const players={[p.id]:p},before=JSON.stringify(players),facts={[p.id]:{lostDays:0,growthScale:1}};
 const a=developUSWinter('history-winter',1996,players,facts,false),b=developUSWinter('history-winter',1996,JSON.parse(before),facts,false);
 expect(a).toEqual(b);expect(JSON.stringify(players)).toBe(before);expect(a.players[p.id]!.gradeLog?.at(-1)?.[0]).toBe(1997);
 expect(()=>developUSWinter('history-winter',1996,players,{},true)).toThrow();
});
it('preserves the source career-ending condition during annual retirement',()=>{
 const p=developmentClass('history-forced-retirement',2025,0)[0]!;p.status='active';p.teamId='us:bal';p.life={...p.life,careerOver:'injury'};
 const result=developUSWinter('history-forced-retirement',2026,{[p.id]:p},{[p.id]:{lostDays:0,growthScale:1}},true);
 expect(result.retired).toContain(p.id);expect(result.players[p.id]!.status).toBe('retired');expect(result.players[p.id]!.teamId).toBeNull();
});
it('develops unsigned professionals in recorded winters, while preserving the source fast-history boundary',()=>{
 const p=developmentClass('history-unattached',2020,0)[0]!;p.status='freeAgent';p.teamId=null;
 const facts={[p.id]:{lostDays:0,growthScale:0.83}},players={[p.id]:p};
 const recorded=developUSWinter('history-unattached',2025,players,facts,true),bootstrap=developUSWinter('history-unattached',2025,players,{},false);
 expect(recorded.players[p.id]!.gradeLog?.at(-1)?.[0]).toBe(2026);
 expect(recorded.players[p.id]!.status).toBe('freeAgent');expect(recorded.retired).toEqual([]);
 expect(bootstrap.players[p.id]).toEqual(p);expect(()=>developUSWinter('history-unattached',2025,players,{},true)).toThrow();
});
it('a cancelled history remains serializable and refuses a changed policy on resume',async()=>{
 const state=createUSHistoryCheckpoint({seed:'history-cancel',foundingYear:2026,clubs:clubs(),policyKey:US_HISTORY_POLICY_KEY}),copy=JSON.stringify(state),signal=AbortSignal.abort();
 const runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:retainUSHistoricalReserve});
 expect((await advanceUSHistory(state,runtime,{signal})).status).toBe('cancelled');expect(JSON.stringify(state)).toBe(copy);assertUSHistoryCheckpoint(JSON.parse(copy));
 await expect(advanceUSHistory(state,{...runtime,policyKey:'unapproved-policy'})).rejects.toThrow();
});
it('a failed annual decision cannot commit partial mutations or advance the checkpoint',async()=>{
 const state=createUSHistoryCheckpoint({seed:'history-atomic',foundingYear:2026,clubs:clubs(),policyKey:US_HISTORY_POLICY_KEY}),before=JSON.stringify(state);
 const runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:retainUSHistoricalReserve});
 runtime.seed=draft=>{draft.personnel.rights['us:bal']!.push('uncommitted');draft.annualBook.appliedYears.push(1996);throw new Error('decision unavailable')};
 await expect(advanceUSHistory(state,runtime)).rejects.toThrow('decision unavailable');expect(JSON.stringify(state)).toBe(before);assertUSHistoryCheckpoint(state);
});
