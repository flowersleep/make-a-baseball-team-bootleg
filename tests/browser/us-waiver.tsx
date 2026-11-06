import {render} from 'preact';
import {useState} from 'preact/hooks';
import {usWaiverFixture} from '../fixtures/us-waiver';
import {USWaiverClaimsView} from '../../src/leagues/us/ui/WaiverClaims';
import {USRule5TrialsView} from '../../src/leagues/us/ui/Rule5Trials';
import {prepareUSRule5Trials,observeUSRule5TrialDay} from '../../src/leagues/us/rule5-trial';
import {addCalendarDays} from '../../src/leagues/us/calendar';
import {applyLocale} from '../../src/i18n/runtime';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const {s}=usWaiverFixture();
const trialIds=s.personnel.rights.club!.slice(0,2);
prepareUSRule5Trials(s.winter!.transactions,trialIds.map(id=>({id,fromClub:'former',toClub:'club',phase:'major',round:1,feeUSD:100000,date:'2026-12-09'})),'2027-03-26','2027-02-22');
for(let n=0;n<15;n++)observeUSRule5TrialDay(s.winter!.transactions,addCalendarDays('2027-02-22',n),new Map([[trialIds[0]!,'club']]));
function Harness(){const [,redraw]=useState(0),[action,setAction]=useState('');return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:'anywhere'}}>{action}</output><USWaiverClaimsView state={s} busy={false} names={id=>id} onAnswer={(id,choice,major)=>setAction(JSON.stringify({id,choice,major}))}/><div data-testid="trial"><USRule5TrialsView state={s} names={id=>id}/></div></main>}
render(<Harness/>,document.getElementById('app')!);
