import {useState} from 'preact/hooks';
import type {SaveFile} from '../save/format';
import {App} from './App';
import {USApp} from '../leagues/us/ui/App';
/** Exactly one league shell owns native close handling and autosave at any time. */
export function GameRouter(){
 const [route,setRoute]=useState<{mode:'korean';fresh:boolean}|{mode:'american';save:SaveFile|null}>({mode:'korean',fresh:false});
 return route.mode==='korean'?<App startFresh={route.fresh} onAmerican={save=>setRoute({mode:'american',save})}/>:<USApp initial={route.save} onInitialConsumed={()=>setRoute(current=>current.mode==='american'&&current.save?{...current,save:null}:current)} onKorean={fresh=>setRoute({mode:'korean',fresh})}/>;
}
