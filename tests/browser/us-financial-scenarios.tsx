/** UI fixture only. Synthetic trophies here are never game initialization data. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {usSetupFixture} from '../fixtures/us-game';
import {USSetupForm} from '../../src/leagues/us/ui/Setup';
import {USScenarioStatus} from '../../src/leagues/us/ui/ScenarioStatus';
import {applyLocale} from '../../src/i18n/runtime';
import type {USGameState} from '../../src/leagues/us/state';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
const initial=usSetupFixture();
function Harness(){
 const [,redraw]=useState(0),[committed,setCommitted]=useState<USGameState|null>(null);
 return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}>
  <nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav>
  <USSetupForm initial={new URLSearchParams(location.search).has('fresh')?null:initial} busy={false} onCommit={async s=>setCommitted(s)}/>
  <output hidden data-testid="committed">{committed?JSON.stringify(committed):''}</output>
  {committed&&<USScenarioStatus game={committed}/>}
 </main>;
}
render(<Harness/>,document.getElementById('app')!);
