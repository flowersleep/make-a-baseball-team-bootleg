/** Component fixture only, with a real coordinator-created return notice. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {usRule5ReturnFixture} from '../fixtures/us-rule5-return';
import {fileUSLiveRule5Return} from '../../src/leagues/us/live-rule5-return';
import {USRule5ReturnsView} from '../../src/leagues/us/ui/Rule5Returns';
import {applyLocale} from '../../src/i18n/runtime';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const {s,job,selector}=usRule5ReturnFixture();
if(new URLSearchParams(location.search).has('selector')){s.userClub=selector;s.winter!.rosterJobs={};}else fileUSLiveRule5Return(s,job);
function Harness(){
 const [,redraw]=useState(0),[action,setAction]=useState('');
 return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:'anywhere'}}>{action}</output><USRule5ReturnsView state={s} busy={false} names={id=>id} onStart={(id,level)=>setAction(JSON.stringify({kind:'rule5ReturnStart',id,level}))} onAnswer={(noticeId,choice,level)=>setAction(JSON.stringify({kind:'rule5ReturnAnswer',noticeId,choice,level}))}/></main>;
}
render(<Harness/>,document.getElementById('app')!);
