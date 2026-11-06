import {it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {parseSave,serializeSave,makeSave} from '../src/save/format';
import {nativeStore} from '../src/save/native';
import {memoryStore,rotateBackups} from '../src/save/store';
import {createNamedSave,listNamedSaves,loadNamedSave} from '../src/save/slots';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {usSeasonView,usSeasonData,type USGameState} from '../src/leagues/us/state';
import {nextUSGame} from '../src/leagues/us/season';
import {chooseExpansionOrder,automaticProtection,availableExpansionPlayers,nextExpansionClub,commitExpansionPick} from '../src/leagues/us/expansion-session';
import {usSetupFixture,usExpansionFixture,usRegularFixture,usQualificationFixture} from './fixtures/us-game';
import {captureUSQualification} from '../src/leagues/us/qualification';
const require=createRequire(import.meta.url),{createSaveFiles}=require('../desktop/save-files.cjs');
it('stores both league types in one native save catalog without converting either schema',async()=>{
 const directory=join(process.cwd(),'../native-integrity-tests');await mkdir(directory,{recursive:true});const disk=await mkdtemp(join(directory,'us-mixed-')),store=nativeStore(createSaveFiles(disk));
 const state=usSetupFixture(),american=makeUSSave(state),korean=makeSave('original-korean');
 const a=await createNamedSave(store,american,'US setup'),k=await createNamedSave(store,korean,'Korean game');
 await store.put('auto',korean);await rotateBackups(store);await store.put('auto',american);
 expect(await loadNamedSave(store,a)).toEqual({...american,slotMeta:{name:'US setup'}});expect(await loadNamedSave(store,k)).toEqual({...korean,slotMeta:{name:'Korean game'}});expect(await store.get('auto-1')).toEqual(korean);
 const rows=await listNamedSaves(store);expect(rows.find(r=>r.slot===a)).toMatchObject({mode:'american',year:2025});expect(rows.find(r=>r.slot===k)).toMatchObject({mode:'korean'});
 expect((await store.get('auto'))!.snapshot!.state).toEqual(state);
});
it('rejects malformed or incompatible American saves before KBO migration can touch them',()=>{
 const original=makeUSSave(usSetupFixture());
 for(const mutate of [(s:any)=>s.snapshot.state.clubs.pop(),(s:any)=>s.snapshot.state.setup.calendars.MLB.opening='2026-02-30',(s:any)=>s.snapshot.state.setup.calendars.AAA.closing='2026-04-02',(s:any)=>s.snapshot.state.setup.calendars.MLB.excluded.push('2025-07-01'),(s:any)=>s.snapshot.state.schema=2,(s:any)=>s.snapshot.at.year++,(s:any)=>s.seed='other',(s:any)=>s.inputs.push({kind:'unknown',at:{year:2025,phase:'founding'}})]){const value=structuredClone(original);mutate(value);expect(()=>parseSave(JSON.stringify(value))).toThrow();}
 expect(()=>parseSave(JSON.stringify({...original,sim:'2.0.43'}))).toThrow();expect(()=>parseSave(JSON.stringify({...original,version:2}))).toThrow();
 expect(parseSave(serializeSave(original))).toEqual(original);
});
it('reserves enough dates for 168 staggered league rounds rather than just 162 games per club',()=>{
 const state=usSetupFixture();state.setup.calendars.MLB={opening:'2026-01-01',closing:'2026-06-16',excluded:[]};
 expect(validUSGameState(state)).toBe(false);state.setup.calendars.MLB.closing='2026-06-17';expect(validUSGameState(state)).toBe(true);
});
it('resumes expansion with its committed ownership and order, refusing a contradictory pick',()=>{
 let s=usExpansionFixture();s.expansion=chooseExpansionOrder(s.expansion,s.expansion.coinWinner,'secondAndThird');s.expansion=automaticProtection(s.expansion,s.personnel);
 const id=availableExpansionPlayers(s.expansion)[0]!.id,club=nextExpansionClub(s.expansion)!;
 const result=commitExpansionPick(s.expansion,s.personnel,club,id);s={...s,expansion:result.session,personnel:result.personnel};
 const restored=parseSave(serializeSave(makeUSSave(s))).snapshot!.state as typeof s;expect(restored).toEqual(s);expect(nextExpansionClub(restored.expansion)).toBe(nextExpansionClub(s.expansion));
 const broken=structuredClone(s);broken.expansion.draft.picks[0]!.clubId=club==='us:user'?'us:cpu':'us:user';expect(validUSGameState(broken)).toBe(false);
});
it('restores a season without duplicating players or changing the next source-engine result',async()=>{
 let state=usRegularFixture(),view=usSeasonView(state);nextUSGame(view,0.5);state={...state,season:usSeasonData(view)};
 const store=memoryStore();await store.put('auto',makeUSSave(state));const restored=(await store.get('auto'))!.snapshot!.state as Extract<USGameState,{phase:'regular'}>;
 expect(nextUSGame(usSeasonView(restored),0.5,true)).toEqual(nextUSGame(usSeasonView(state),0.5,true));
 const broken=structuredClone(state);broken.season.scores[0]!.id='wrong-game';expect(validUSGameState(broken)).toBe(false);
});
it('persists qualification draws inside the game and rejects altered outcomes',()=>{
 const state=usQualificationFixture(),view=usSeasonView(state),q=captureUSQualification(view,'2026-03-26');state.season=usSeasonData(view);
 const draws=q.leagues.flatMap(side=>side.decisions).filter(d=>d.status==='resolved'&&d.draw);expect(draws.length).toBeGreaterThan(0);
 const restored=parseSave(serializeSave(makeUSSave(state))).snapshot!.state as typeof state;
 expect(captureUSQualification(usSeasonView(restored),'2026-03-26')).toEqual(q);
 expect(()=>captureUSQualification(usSeasonView(restored),'2026-07-17')).toThrow();
 const bad=structuredClone(state);bad.season.qualification!.leagues[0].seeds.reverse();expect(validUSGameState(bad)).toBe(false);
 const changed=structuredClone(state),draw=changed.season.qualification!.leagues.flatMap(side=>side.decisions).find(d=>d.status==='resolved'&&d.draw);
 if(draw?.status!=='resolved'||!draw.draw)throw Error('No saved draw');draw.draw.winner='other';expect(validUSGameState(changed)).toBe(false);
});
