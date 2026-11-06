import {afterEach,expect,it,vi} from 'vitest';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {makeUSSave} from '../src/leagues/us/save';
import {usSetupFixture} from './fixtures/us-game';
import {nativeStore} from '../src/save/native';
import {listNamedSaves,loadNamedSave} from '../src/save/slots';
import {setLocale} from '../src/i18n';
import type {BaseballDesktopBridge} from '../src/desktop/bridge';
const require=createRequire(import.meta.url),{createSaveFiles}=require('../desktop/save-files.cjs');
afterEach(()=>setLocale('ko'));
async function disk(){const root=join(process.cwd(),'../native-integrity-tests');await mkdir(root,{recursive:true});const folder=await mkdtemp(join(root,'catalog-'));const files:BaseballDesktopBridge['save']=createSaveFiles(folder);return {files,store:nativeStore(files)}}
it('lists current native slots without reading their full payload and resolves club names in every display language',async()=>{
 const {files,store}=await disk(),state=usSetupFixture(),club=state.clubs.find(c=>c.id===state.userClub)!;
 club.names={ko:'도시 타이탄스',en:'City Titans',ja:'シティタイタンズ'};
 const save={...makeUSSave(state),slotMeta:{name:'Shared label'}};await store.put('manual-test',save);
 const read=vi.spyOn(files,'read');
 for(const locale of ['ko','en','ja'] as const){setLocale(locale);expect((await listNamedSaves(store))[0]).toMatchObject({team:club.names[locale],name:'Shared label',mode:'american',year:state.year,problem:null})}
 expect(read).not.toHaveBeenCalled();expect(await loadNamedSave(store,'manual-test')).toEqual(save);expect(read).toHaveBeenCalledTimes(1);
});
it('a valid display envelope never bypasses full game validation when the player loads the slot',async()=>{
 const {files,store}=await disk(),save=makeUSSave(usSetupFixture());
 (save.snapshot!.state as {schema:number}).schema=99;await files.write('manual-invalid',JSON.stringify(save));
 expect((await listNamedSaves(store))[0]!.problem).toBeNull();
 await expect(loadNamedSave(store,'manual-invalid')).rejects.toThrow();
});
