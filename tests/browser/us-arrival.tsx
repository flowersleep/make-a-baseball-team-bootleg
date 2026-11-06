/** Synthetic UI fixture only, not an initialized or validated live save. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {usArrivalFixture} from '../fixtures/us-arrival';
import {createUSArrivalSigningGate} from '../../src/leagues/us/live-arrival-market';
import {USArrivalRosterView} from '../../src/leagues/us/ui/ArrivalRoster';
import {applyLocale} from '../../src/i18n/runtime';
import type {USPlayingState} from '../../src/leagues/us/state';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const {s,signing}=usArrivalFixture(),september=new URLSearchParams(location.search).has('september');
if(september){s.date='2027-09-01';s.winter!.payroll.through='2027-08-31';s.playing!.season.registration.through='2027-08-31';signing.contract.signedOn=s.date;}
s.playing!.freeAgency={assignmentReviews:{},arrivalSerial:0,rosterJobs:{}} as NonNullable<USPlayingState['freeAgency']>;
createUSArrivalSigningGate(s).gate(signing);
const state={...s.playing,personnel:s.personnel,userClub:s.userClub,date:s.date} as USPlayingState;
function Harness(){
 const [,redraw]=useState(0),[action,setAction]=useState('');
 return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:'anywhere'}}>{action}</output><USArrivalRosterView state={state} busy={false} onApprove={(id,major)=>setAction(JSON.stringify({type:'approve',id,major}))} onWithdraw={id=>setAction(JSON.stringify({type:'withdraw',id}))}/></main>;
}
render(<Harness/>,document.getElementById('app')!);
