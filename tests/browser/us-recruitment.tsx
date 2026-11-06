/** Synthetic presentation/interaction evidence; no simulated-season claims. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USRecruitmentView} from '../../src/leagues/us/ui/Recruitment';
import {usRecruitmentFixture} from '../fixtures/us-recruitment';
import {advanceUSProgression} from '../../src/leagues/us/progression';
import type {USPlayingState} from '../../src/leagues/us/state';
import {applyLocale} from '../../src/i18n/runtime';
import {getLocale} from '../../src/i18n';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
function Harness(){
 const [state,setState]=useState(usRecruitmentFixture),[,redraw]=useState(0);
 return <main style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><USRecruitmentView state={state} busy={false} names={id=>state.clubs.find(c=>c.id===id)!.names[getLocale()]} onAction={action=>setState(advanceUSProgression(state,action) as USPlayingState)}/></main>;
}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
