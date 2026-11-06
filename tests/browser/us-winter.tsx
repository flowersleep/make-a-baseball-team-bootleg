/** Reduced production view; component layout/action routing only. No native
 * save or simulated season assertion is made by this browser harness. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USWinterEvents} from '../../src/leagues/us/ui/WinterEvents';
import {USOffseasonView} from '../../src/leagues/us/ui/Offseason';
import {USRule5View} from '../../src/leagues/us/ui/Rule5';
import {USOpeningRosterView} from '../../src/leagues/us/ui/OpeningRoster';
import type {USGameState} from '../../src/leagues/us/state';
import {applyLocale} from '../../src/i18n/runtime';
import {getLocale} from '../../src/i18n';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const fixture=new URLSearchParams(location.search).get('fixture')!;
const rule5=new URLSearchParams(location.search).has('rule5');
const opening=new URLSearchParams(location.search).has('opening');
const daily=new URLSearchParams(location.search).has('daily');
const state=await (await fetch(fixture)).json() as Extract<USGameState,{phase:'offseason'}>;
// Presentation-only alternatives do not select a policy in a game save.
const lead=new URLSearchParams(location.search).get('testLead');
if(opening&&(lead==='15'||lead==='33'))state.setup.openingRosterLeadDays=Number(lead) as 15|33;
if(opening&&new URLSearchParams(location.search).has('blocked')){
 // Presentation fixture only: never saved as a real player response.
 const o=state.winter!.opening!;o.stage='resolving';o.blocked=[{id:state.personnel.reserve40[state.userClub]![0]!,clubId:state.userClub,reason:'refused'}];
}
function Harness(){
 const [,redraw]=useState(0),[action,setAction]=useState('');
 const names=(id:string)=>state.clubs.find(c=>c.id===id)!.names[getLocale()];
 if(daily)return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:'anywhere'}}>{action}</output><USOpeningRosterView state={state} busy={false} onAction={a=>setAction(JSON.stringify(a))}/><USOffseasonView state={state} busy={false} names={names} onReview={()=>{}} onReviewAll={()=>{}} onMajorOffer={(id,offer)=>setAction(JSON.stringify({type:'majorOffer',id,offer}))} onMinorOffer={(id,offer)=>setAction(JSON.stringify({type:'minorOffer',id,offer}))} onAdvance={()=>setAction('advance')}/></main>;
 return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:"anywhere"}}>{action}</output>{opening?<USOpeningRosterView state={state} busy={false} onAction={a=>setAction(JSON.stringify(a))}/>:rule5?<USRule5View state={state} busy={false} names={names} onAction={a=>setAction(JSON.stringify(a))}/>:<><USWinterEvents state={state} busy={false} names={names} onAction={a=>setAction(JSON.stringify(a))}/><USOffseasonView state={state} busy={false} names={names} onReview={()=>{}} onReviewAll={()=>{}} onMajorOffer={()=>{}} onMinorOffer={()=>{}} onAdvance={()=>{}}/></>}</main>;
}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
