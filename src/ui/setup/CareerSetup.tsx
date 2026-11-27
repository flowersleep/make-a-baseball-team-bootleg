import {CareerPreferences} from './CareerPreferences';
import {ScenarioMedals,ScenarioClearBadge} from './ScenarioMedals';
import {useRef,useState} from 'preact/hooks';
import {t, displayText} from '../../i18n';
import {scenariosFor, leagueScenario, scenarioText} from '../../content/scenarios/catalog';
import {careerCandidates,careerClubs} from '../../league/takeover';
import type {ExpansionSettings,LeagueState} from '../../league/state';
import type {FoundingForm} from '../NewGame';
import {NextNewGame} from '../next/NewGame';
import {ChoiceGrid} from './ChoiceGrid';
import {DifficultyStars} from '../../presentation/DifficultyStars';
import {money} from '../format';
import {GmSetup} from './GmSetup';
import {defaultGm,type GmProfile} from '../../league/gm-profile';
import {clubContentEnabled} from '../../content/flags';

export interface CareerSetupProps {
  f:FoundingForm; initialSeed:string; busy:string|null;
  onFound:(settings:ExpansionSettings,seed:string)=>void;
  onSpectate:(seed:string)=>void;
  onPrepare:(seed:string,era:number)=>Promise<LeagueState>;
  onTakeover:(state:LeagueState,settings:ExpansionSettings)=>void;
}
type Mode='found'|'takeover'|'scenario'|'spectate';
const text=(key:string)=>t(`port.content.start.${key}` as Parameters<typeof t>[0]);

export function CareerSetup(props:CareerSetupProps) {
  const {f,busy,initialSeed}=props;
  const [mode,setMode]=useState<Mode>('found');
  const [selected,setSelected]=useState('takeoverFree');
  const [filter,setFilter]=useState<'all'|'found'|'takeover'>('all');
  const [preview,setPreview]=useState<LeagueState|null>(null);
  const [club,setClub]=useState('');
  const [error,setError]=useState('');
  const [gm,setGm]=useState<GmProfile>(defaultGm);
  const withGm=(settings:ExpansionSettings):ExpansionSettings=>clubContentEnabled()?{...settings,gm}:settings;
  const request=useRef(0);
  const extra=leagueScenario(selected);
  const definition=mode==='takeover'?leagueScenario('takeoverFree'):mode==='scenario'?extra:null;
  const taking=mode==='takeover'||mode==='scenario'&&definition?.start.kind==='takeover';
  const seed=f.seed.trim()||initialSeed;
  const year=definition?.year??f.y0;
  const candidates=preview&&definition?careerCandidates(preview,definition):[];
  const snapshots=preview?careerClubs(preview):[];
  const team=preview?.teams.find(c=>c.id===club);
  const chooseMode=(value:Mode)=>{request.current++;setMode(value);setPreview(null);setClub('');setError('');f.pickScenario(null);setSelected(value==='scenario'?scenariosFor(f.leagueId)[0]!.id:'takeoverFree');};
  const chooseScenario=(id:string)=>{request.current++;setSelected(id);setPreview(null);setClub('');setError('');f.pickScenario(f.scenarios.find(s=>s.id===id)?.id??null);if(leagueScenario(id))f.pickContentScenario(id);};
  const prepare=async()=>{const token=++request.current;setError('');try{
    const next=await props.onPrepare(seed,year-2026);
    if(token!==request.current)return;
    const eligible=definition?careerCandidates(next,definition):[];
    setPreview(next);setClub(eligible[0]??'');
  }catch(e){if(token===request.current)setError(e instanceof Error?e.message:String(e));}};
  const scenarioOptions=[...f.scenarios.map(s=>({id:s.id,kind:'found',title:displayText(s.title),description:displayText(s.tagline),detail:<><DifficultyStars value={s.stars}/><ScenarioClearBadge medal={f.clears[s.id]}/></>})),
    ...scenariosFor(f.leagueId).map(s=>({id:s.id,kind:s.start.kind,title:scenarioText(s.id,'title'),description:scenarioText(s.id,'tagline',team?displayText(team.name):text('yourClub')),detail:<><DifficultyStars value={s.stars}/><ScenarioClearBadge medal={f.clears[s.id]}/></>}))];
  return <main class="page career-setup">
    <header class="career-heading"><p class="eyebrow">{text('eyebrow')}</p><h2>{text('title')}</h2><p>{text('intro')}</p></header>
    <ChoiceGrid label={text('role')} value={mode} disabled={!!busy} onChange={chooseMode}
      options={(['found','takeover','scenario','spectate'] as const).map(id=>({id,title:text(id),description:text(`${id}Note`)}))}/>
    {mode==='scenario'&&<section class="bento-panel scenario-library">
      <header class="section-heading"><h3>{text('scenario')}</h3><label>{text('startType')}<select value={filter} disabled={!!busy} onChange={e=>setFilter(e.currentTarget.value as typeof filter)}>
        {(['all','found','takeover'] as const).map(id=><option value={id}>{text(id)}</option>)}
      </select></label></header>
      <ChoiceGrid label={text('scenario')} value={selected} disabled={!!busy} onChange={chooseScenario} options={scenarioOptions.filter(s=>filter==='all'||filter===s.kind)}/>
      {definition&&<div class="scenario-story"><h3>{scenarioText(definition.id,'title')}</h3>
        <p>{scenarioText(definition.id,'story1',team?displayText(team.name):text('yourClub'))}</p><p>{scenarioText(definition.id,'story2',team?displayText(team.name):text('yourClub'))}</p>
        <p class="scenario-goal">{scenarioText(definition.id,'goal',team?displayText(team.name):text('yourClub'))}</p>
        <ScenarioMedals career={definition}/>
      </div>}
      {f.def&&<div class="scenario-story">{f.def.story.map(line=><p>{displayText(line)}</p>)}<p class="scenario-goal">{displayText(f.def.goal)}</p><ScenarioMedals original={f.def}/></div>}
    </section>}
    {mode!=='spectate'&&clubContentEnabled()&&<GmSetup gm={gm} onChange={setGm} disabled={!!busy}/>}
    {taking?<div class="career-grid">
      <section class="bento-panel"><h3>{text('chooseClub')}</h3><p class="muted">{text('inherit')}</p>
        {!preview?<><p>{text('history')}</p><button type="button" class="primary" disabled={!!busy} onClick={prepare}>{text('prepare')}</button></>:
          candidates.length?<ChoiceGrid label={text('chooseClub')} value={club} disabled={!!busy} onChange={setClub} options={candidates.map(id=>{
            const c=preview.teams.find(c=>c.id===id)!,snap=snapshots.find(c=>c.id===id)!;
            return {id,title:displayText(c.name),description:displayText(c.region),detail:`${text('lastRank')} ${snap.rank} · ${text('payroll')} ${money(snap.payroll)}`};
          })}/>:<p role="status">{text('noClub')}</p>}
      </section>
      <aside class="bento-panel career-summary"><p class="eyebrow">{text('appointment')}</p><h3>{team?displayText(team.name):text('chooseClub')}</h3>
        <dl><div><dt>{text('year')}</dt><dd>{year}</dd></div><div><dt>{text('role')}</dt><dd>{text('gm')}</dd></div><div><dt>{text('scenario')}</dt><dd>{definition?scenarioText(definition.id,'title'):text('takeover')}</dd></div></dl>
        <p>{text('inherit')}</p><button type="button" class="primary" disabled={!!busy||!club||!preview} onClick={()=>preview&&props.onTakeover(preview,withGm({...f.settings,start:'takeover',takeoverClub:club,leagueScenario:definition!.id}))}>{text('appoint')}</button>
      </aside>
      <CareerPreferences form={f} busy={!!busy}/>
    </div>:mode==='spectate'?<section class="bento-panel spectator-choice"><h3>{text('spectate')}</h3><p>{text('spectateConfirm')}</p>
      <div class="actions"><button type="button" disabled={!!busy} onClick={()=>chooseMode('takeover')}>{text('takeover')}</button><button type="button" class="primary" disabled={!!busy} onClick={()=>props.onSpectate(seed)}>{text('watch')}</button></div>
    </section>:<NextNewGame {...props} onFound={(settings,s)=>props.onFound(withGm({...settings,...(definition?{leagueScenario:definition.id,start:'found' as const}:{} )}),s)}/>}
    {(busy||error)&&<p class={error?'notice':'status'} role={error?'alert':'status'}>{error||busy}</p>}
  </main>;
}
