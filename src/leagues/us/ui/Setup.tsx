import {useState} from 'preact/hooks';
import {getLocale,t,displayText} from '../../../i18n';
import {SCENARIOS} from '../../../league/scenarios';
import {createUSClubNames,type ExpansionLocation} from '../names';
import type {USFinanceProfile} from '../rules';
import {usFinanceProfile} from '../scenario-finance';
import {isFinancialScenario} from '../../../league/financial-scenario-rules';
import {USScenarioDetails} from './ScenarioStatus';
import {availableUSScenario,defaultUSScenarioYear} from '../scenario-setup';
import {defaultUSCalendar,type USCalendarPlan} from '../calendar';
import {US_LEVELS,type USLevel} from '../player-supply';
import {US_SCENARIOS,type USScenario,type USGameState} from '../state';
import {validUSGameState} from '../save-check';
import type {USDivision,USLeague} from '../types';
import './expansion.css';
import {USHistoryStructure} from './HistoryStructure';

export function USSetupForm({initial,busy,onCommit}:{initial:Extract<USGameState,{phase:'setup'}>|null;busy:boolean;onCommit:(s:USGameState)=>Promise<void>}){
 const locale=getLocale();
 const [seed,setSeed]=useState(initial?.seed??`us-${crypto.randomUUID()}`),[year,setYear]=useState(initial?.year??defaultUSScenarioYear('sandbox')),[scenario,setScenario]=useState<USScenario>(initial?.setup.scenario??'sandbox'),[profile,setProfile]=useState<USFinanceProfile>(initial?.setup.profile??'standard'),[entry,setEntry]=useState<'immediate'|'afterMinors'>(initial?.setup.entry??'afterMinors');
 const [locations,setLocations]=useState<[ExpansionLocation,ExpansionLocation]>(initial?.setup.expansion??[{id:'us:user',league:'A',division:'east',city:{ko:'',en:'',ja:''}},{id:'us:cpu',league:'B',division:'west',city:{ko:'',en:'',ja:''}}]);
 const [calendars,setCalendars]=useState<Record<USLevel,USCalendarPlan>>(initial?.setup.calendars??Object.fromEntries(US_LEVELS.map(l=>[l,defaultUSCalendar(2028,l)])) as Record<USLevel,USCalendarPlan>);
 const [problem,setProblem]=useState(''),[yearEdited,setYearEdited]=useState(!!initial);
 const updateLocation=(i:0|1,change:Partial<ExpansionLocation>)=>setLocations(old=>old.map((c,n)=>n===i?{...c,...change}:c) as typeof old);
 const changeYear=(next:number,mode=entry)=>{
  const entryYear=next+(mode==='immediate'?1:2);setYear(next);setEntry(mode);
  if(Number.isSafeInteger(entryYear)&&entryYear>=1900&&entryYear<=9999)setCalendars(old=>Object.fromEntries(US_LEVELS.map(l=>[l,{opening:`${entryYear}${old[l].opening.slice(4)}`,closing:`${entryYear}${old[l].closing.slice(4)}`,excluded:old[l].excluded.map(d=>`${entryYear}${d.slice(4)}`)}])) as typeof old);
 };
 const supported=availableUSScenario(scenario);
 const chooseScenario=(id:USScenario)=>{setScenario(id);if(!yearEdited)changeYear(defaultUSScenarioYear(id));};
 const budget=usFinanceProfile(profile,isFinancialScenario(scenario)?scenario:undefined),usd=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
 const submit=async(e:Event)=>{e.preventDefault();setProblem('');try{
  if(!supported)throw new Error(t('port.us.scenario.pending'));
  const clubs=createUSClubNames(seed.trim(),locations),state:USGameState={mode:'us',schema:1,seed:seed.trim(),year,phase:'setup',userClub:locations[0].id,clubs,setup:{foundingYear:year,scenario,profile,entry,expansion:locations,calendars,...(isFinancialScenario(scenario)?{scenarioRulesVersion:1 as const}:{})}};
  if(!validUSGameState(state))throw new Error(t('port.us.setup.invalid'));
  await onCommit(state);
 }catch(e){setProblem(e instanceof Error&&e.message.startsWith('US_RULE:')?t('port.us.setup.invalid'):e instanceof Error?e.message:String(e));}};
 return <form class="us-expansion us-setup" onSubmit={submit}>
  <h2>{t('port.us.setup.title')}</h2><p class="notice">{t('port.us.setup.preview')}</p>{problem&&<p class="notice" role="alert">{problem}</p>}
  <div class="us-setup-grid">
   <label>{t('port.us.setup.scenario')}<select aria-label={t('port.us.setup.scenario')} value={scenario} disabled={busy} onChange={e=>chooseScenario(e.currentTarget.value as USScenario)}>{US_SCENARIOS.map(id=><option value={id} key={id} disabled={!availableUSScenario(id)}>{id==='sandbox'?t('port.us.setup.sandbox'):displayText(SCENARIOS.find(s=>s.id===id)!.title)}</option>)}</select></label>
   <label>{t('port.us.setup.year')}<input type="number" min="1900" max="9997" required value={year} disabled={busy} onInput={e=>{setYearEdited(true);changeYear(Number(e.currentTarget.value))}}/></label>
   <label>{t('port.us.setup.entry')}<select value={entry} disabled={busy} onChange={e=>changeYear(year,e.currentTarget.value as typeof entry)}><option value="immediate">{t('port.us.setup.immediate',{year:year+1})}</option><option value="afterMinors">{t('port.us.setup.afterMinors',{year:year+2})}</option></select></label>
   <label>{t('port.us.setup.profile')}<select value={profile} disabled={busy} onChange={e=>setProfile(e.currentTarget.value as USFinanceProfile)}>{(['lean','standard','ambitious'] as const).map(p=><option value={p} key={p}>{t(p==='lean'?'port.us.setup.lean':p==='standard'?'port.us.setup.standard':'port.us.setup.ambitious')}</option>)}</select></label>
  </div><p>{t('port.us.setup.budget',{cash:usd(budget.cash),payroll:usd(budget.payrollBudget),support:usd(budget.annualOwnerSupport)})}</p>
  <USScenarioDetails scenario={scenario}/>
  {scenario==='past'&&<button type="button" disabled={busy} onClick={()=>{setYearEdited(false);changeYear(defaultUSScenarioYear(scenario));}}>{t('port.us.scenario.resetYear',{year:defaultUSScenarioYear(scenario)})}</button>}
  <div class="us-setup-grid">{locations.map((c,index)=>{const i=index as 0|1;return <fieldset key={c.id}><legend>{t(i===0?'port.us.setup.userClub':'port.us.setup.cpuClub')}</legend>
   <label>{t('port.us.setup.city')}<input data-us-city={i} required maxLength={60} value={c.city[locale]} disabled={busy} onInput={e=>{const value=e.currentTarget.value;updateLocation(i,{city:{ko:value,en:value,ja:value}})}}/></label>
   <label>{t('port.us.setup.name')}<input maxLength={80} value={c.userName??''} disabled={busy} placeholder={t('port.us.setup.randomName')} onInput={e=>updateLocation(i,{userName:e.currentTarget.value||undefined})}/></label>
   <label>{t('port.us.setup.league')}<select value={c.league} disabled={busy} onChange={e=>{const side=e.currentTarget.value as USLeague;setLocations(old=>old.map((club,n)=>({...club,league:n===i?side:side==='A'?'B':'A'})) as typeof old)}}><option value="A">{t('port.us.setup.leagueA')}</option><option value="B">{t('port.us.setup.leagueB')}</option></select></label>
   <label>{t('port.us.setup.division')}<select value={c.division} disabled={busy} onChange={e=>updateLocation(i,{division:e.currentTarget.value as USDivision})}>{(['east','central','west'] as const).map(d=><option value={d} key={d}>{t(d==='east'?'port.us.setup.east':d==='central'?'port.us.setup.central':'port.us.setup.west')}</option>)}</select></label>
  </fieldset>})}</div>
  <details><summary>{t('port.us.setup.calendar')}</summary><p>{t('port.us.setup.calendarHelp')}</p>{US_LEVELS.map(level=><fieldset key={level}><legend>{level==='MLB'?t('port.us.setup.major'):level}</legend><div class="us-setup-grid">
   <label>{t('port.us.setup.opening')}<input type="date" required disabled={busy} value={calendars[level].opening} onInput={e=>setCalendars({...calendars,[level]:{...calendars[level],opening:e.currentTarget.value}})}/></label>
   <label>{t('port.us.setup.closing')}<input type="date" required disabled={busy} value={calendars[level].closing} onInput={e=>setCalendars({...calendars,[level]:{...calendars[level],closing:e.currentTarget.value}})}/></label>
   <label>{t('port.us.setup.excluded')}<input disabled={busy} value={calendars[level].excluded.join(', ')} onInput={e=>setCalendars({...calendars,[level]:{...calendars[level],excluded:e.currentTarget.value.split(',').map(s=>s.trim()).filter(Boolean)}})}/></label>
  </div></fieldset>)}</details>
  <USHistoryStructure/>
  <label>{t('port.us.setup.seed')}<input required value={seed} disabled={busy} onInput={e=>setSeed(e.currentTarget.value)}/></label>
  <p class="muted">{t('port.us.setup.rules')}</p><button class="primary" type="submit" disabled={busy||!supported}>{t('port.us.setup.save')}</button>
 </form>;
}
