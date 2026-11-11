import {render} from 'preact';
import {useState} from 'preact/hooks';
import {NewGame} from '../../src/ui/NewGame';
import type {LeagueState} from '../../src/league/state';
import '../../src/ui/styles.css';
import '../../src/ui/next.css';
import '../../src/presentation/fonts.css';
import '../../src/ui/bento.css';
/** Local QA boundary. Failure/empty responses never reach a real worker or save slot. */
function Harness(){
 const [busy,setBusy]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
 const prepare=async()=>{
  setBusy('QA loading');await new Promise(r=>setTimeout(r,400));setBusy(null);setAttempt(attempt+1);
  if(attempt===0)throw Error('QA recoverable failure');
  return {teams:[],rosters:{},players:{},history:[],year:2026} as unknown as LeagueState;
 };
 return <NewGame seed="qa" busy={busy} onFound={()=>{}} onSpectate={()=>{}} onPrepare={prepare} onTakeover={()=>{}}/>;
}
render(<Harness/>,document.getElementById('app')!);
