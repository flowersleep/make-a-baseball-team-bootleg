import {useState} from 'preact/hooks';
import {t,displayText} from '../../i18n';
import type {ExpansionSettings,LeagueState} from '../../league/state';
import {ChoiceGrid} from './ChoiceGrid';
/** Observer-to-GM transition is an inline panel; never a second application or blocking overlay. */
export function ObserverAppointment({league,busy,onAppoint}:{league:LeagueState;busy:boolean;onAppoint:(settings:ExpansionSettings)=>void}) {
  const [open,setOpen]=useState(false),[club,setClub]=useState('');
  const teams=league.teams.filter(c=>c.firstTeamFrom!==null&&c.firstTeamFrom<=league.year&&league.rosters[c.id]);
  const id=club||teams[0]?.id;
  const text=(key:string)=>t(`port.content.start.${key}` as Parameters<typeof t>[0]);
  return <section class="bento-panel observer-appointment"><div class="section-heading"><div><h3>{text('spectate')}</h3><p>{text('spectateNote')}</p></div>
    <button type="button" aria-expanded={open} disabled={busy} onClick={()=>setOpen(!open)}>{text('takeover')}</button></div>
    {open&&<><ChoiceGrid label={text('chooseClub')} value={id??''} onChange={setClub} disabled={busy} options={teams.map(c=>({id:c.id,title:displayText(c.name),description:displayText(c.region)}))}/>
      <p class="actions"><button type="button" class="primary" disabled={busy||!id||!!league.pending} onClick={()=>onAppoint({start:'takeover',takeoverClub:id,leagueScenario:'takeoverFree',name:'',short:'',color:'#0f6e8c',cityId:'',parentType:'midsize',parentName:'',stadium:'existing',promotion:'immediate',difficulty:'normal',scenario:null,tutorial:true})}>{text('appoint')}</button></p></>}
  </section>;
}
