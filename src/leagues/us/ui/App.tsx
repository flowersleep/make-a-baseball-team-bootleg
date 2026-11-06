import {useEffect,useRef,useState} from 'preact/hooks';
import {t,getLocale} from '../../../i18n';
import {type SaveFile} from '../../../save/format';
import {AUTO_SLOT,UNDO_SLOT,rotateBackups,openStore,type SaveStore} from '../../../save/store';
import {createNamedSave,overwriteNamedSave,loadNamedSave} from '../../../save/slots';
import {desktopBridge} from '../../../desktop/bridge';
import {SaveSlots,type SaveSlotMode} from '../../../ui/SaveSlots';
import {LanguagePicker} from '../../../ui/LanguagePicker';
import {US_SAVE_FORMAT} from '../save-check';
import {makeUSSave} from '../save';
import {usSeasonView,usSeasonData,type USGameState} from '../state';
import {USSetupForm} from './Setup';
import {USScenarioStatus} from './ScenarioStatus';
import {USExpansionDraft} from './ExpansionDraft';
import {chooseExpansionOrder,automaticProtection,nextExpansionClub,availableExpansionPlayers,commitExpansionPick} from '../expansion-session';
import {keepValue} from '../../../league/players';
import {usStandings} from '../season';
import {US_LEVELS,type USLevel} from '../player-supply';
import {USQualificationView} from './Qualification';
import {captureUSQualification} from '../qualification';
import {runUSProgression} from './worker-client';
import type {USProgressAction} from '../progression';
import {USPostseasonView} from './Postseason';
import {USHistoryView} from './History';
import {startUSHistory} from '../history-session';
import {nextUSSeasonDate} from '../season-calendar';
import {USMinorPostseasonView} from './MinorPostseason';
import {openUSFoundingSeason} from '../founding-session';
import {completeUSExpansion} from '../expansion-transition';
import {USOffseasonView} from './Offseason';
import {USPlayingFreeAgencyView} from './PlayingFreeAgency';
import {reviewUSContract,reviewAllUSContracts} from '../contract-review';
import {submitUSOffseasonMajorOffer,submitUSOffseasonMinorOffer} from '../offseason-session';
import {canCloseUSPlayingSeason} from '../season-transition';
import {USRecruitmentView} from './Recruitment';
import {nextUSRecruitmentEvent} from '../recruitment-calendar';
import {USWaiverCalendarSettings} from './WaiverCalendar';
import {USWinterEvents} from './WinterEvents';
import {pickUSLiveExpansion,completeUSLiveExpansion} from '../live-expansion';

export function USApp({initial,onKorean,onInitialConsumed}:{initial:SaveFile|null;onKorean:(fresh:boolean)=>void;onInitialConsumed?:()=>void}){
 const [store,setStore]=useState<SaveStore|null>(null),[game,setGame]=useState<USGameState|null>(initial?.snapshot?.state as USGameState??null),[menu,setMenu]=useState<SaveSlotMode|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[level,setLevel]=useState<USLevel>('MLB');
 const [loadedRevision,setLoadedRevision]=useState(0);
 const current=useRef(game),disk=useRef<SaveStore|null>(null),work=useRef<Promise<void>>(Promise.resolve()),locked=useRef(false),closing=useRef(false),savedSeed=useRef(initial?.seed??null);current.current=game;
 const pauseHistory=useRef(false);
 // State owns the loaded save now. The router must not retain the initial full
 // career forever after workers replace its mutable simulation.
 useEffect(()=>{onInitialConsumed?.()},[]);
 const persist=async(s:USGameState)=>{if(!disk.current)throw new Error(t('port.us.app.storage'));const save=makeUSSave(s);if(savedSeed.current!==s.seed){await rotateBackups(disk.current);savedSeed.current=s.seed;}await disk.current.put(AUTO_SLOT,save);};
 const perform=(fn:()=>Promise<void>)=>{
  if(locked.current||closing.current)return Promise.reject(new Error(t('port.us.app.wait')));
  locked.current=true;setBusy(true);setNotice('');const job=fn();work.current=job.then(()=>undefined,()=>undefined);
  return job.catch(e=>{setNotice(e instanceof Error&&e.message.startsWith('US_RULE:')?t('port.us.app.invalid'):e instanceof Error?e.message:String(e));throw e;}).finally(()=>{locked.current=false;setBusy(false)});
 };
 const act=(fn:(s:USGameState)=>USGameState)=>void perform(async()=>{const next=fn(current.current!);await persist(next);current.current=next;setGame(next);}).catch(()=>undefined);
 const historyLoop=async()=>{
  pauseHistory.current=false;
  if(current.current?.phase==='history'&&current.current.history.stage==='complete'){const next=openUSFoundingSeason(current.current);await persist(next);current.current=next;setGame(next);}
  while(!pauseHistory.current&&!closing.current&&current.current?.phase==='history'&&current.current.history.stage!=='complete'){
   const next=await runUSProgression(current.current,{type:'history',maxGames:512},undefined,p=>setNotice(t('port.us.history.progress',{year:p.year,bootstrap:p.completedBootstrapYears,recorded:p.completedRecordedYears,games:p.completedGames})));
   await persist(next);current.current=next;setGame(next);
  }
  setNotice(t(current.current?.phase!=='history'?'port.us.history.complete':'port.us.history.paused'));
 };
 const commit=(next:USGameState)=>perform(async()=>{const state=next.phase==='setup'?startUSHistory(next):next;await persist(state);current.current=state;setGame(state);if(state.phase==='history')await historyLoop();else setNotice(t('port.us.setup.saved'));});
 useEffect(()=>{let disposed=false;void openStore().then(s=>{if(!disposed){disk.current=s;setStore(s)}}).catch(e=>setNotice(String(e)));return()=>{disposed=true}},[]);
 const closeHandler=useRef<()=>Promise<void>>(async()=>undefined);
 closeHandler.current=async()=>{closing.current=true;pauseHistory.current=true;await work.current;if(current.current)await persist(current.current);};
 useEffect(()=>{const desktop=desktopBridge();if(!desktop)return;const off=desktop.lifecycle.onCloseRequested(id=>{void closeHandler.current().then(()=>desktop.lifecycle.finishClose(id,null),e=>{closing.current=false;setNotice(String(e));desktop.lifecycle.finishClose(id,String(e))})});desktop.lifecycle.ready();return off},[]);
 const load=(slot:string)=>perform(async()=>{const s=await loadNamedSave(store!,slot);if(current.current)await persist(current.current);await store!.copy(AUTO_SLOT,UNDO_SLOT);await store!.put(AUTO_SLOT,s);setMenu(null);if(s.format!==US_SAVE_FORMAT){onKorean(false);return;}savedSeed.current=s.seed;current.current=s.snapshot!.state as USGameState;setGame(current.current);setLoadedRevision(n=>n+1);});
 const save=(name:string,slot?:string)=>perform(async()=>{if(!current.current)throw new Error(t('port.us.app.storage'));await persist(current.current);const s=makeUSSave(current.current);if(slot)await overwriteNamedSave(store!,slot,s,name);else await createNamedSave(store!,s,name);setMenu(null);setNotice(t('port.save.savedName',{name}));});
 const names=(id:string)=>game?.clubs.find(c=>c.id===id)?.names[getLocale()]??id;
 const nextDate=game&&'season' in game?[nextUSSeasonDate(usSeasonView(game)),game.recruitment?nextUSRecruitmentEvent(game.recruitment)?.date:null].filter((d):d is string=>!!d).sort()[0]??null:null;
 const progressAction=(action:USProgressAction)=>void perform(async()=>{const next=await runUSProgression(current.current!,action,(done,total)=>setNotice(t('port.us.progress.working',{done,total})),undefined,p=>setNotice(t('port.us.winterEvents.processing',{count:p.blocks})));await persist(next);current.current=next;setGame(next);setNotice('');}).catch(()=>undefined);
 return <main class="us-app" style={{maxWidth:1400,margin:'0 auto',padding:'20px'}}>
  <header class="masthead"><div><h1>{t('port.league.american')}</h1>{game&&<p>{names(game.userClub)} · {game.year}</p>}</div><div class="row-actions"><button type="button" disabled={busy||!store||!game} onClick={()=>setMenu('save')}>{t('port.us.app.save')}</button><button type="button" disabled={busy||!store} onClick={()=>setMenu('load')}>{t('port.us.app.load')}</button><button type="button" disabled={busy} onClick={()=>void perform(async()=>{if(current.current)await persist(current.current);onKorean(true)}).catch(()=>undefined)}>{t('port.league.back')}</button><LanguagePicker/></div></header>
  {game&&game.phase!=='setup'&&<USScenarioStatus game={game}/>}
  {notice&&<p class="notice" role="status">{notice}</p>}
  {game&&game.phase!=='setup'&&<USWaiverCalendarSettings value={game.setup.waiverCalendar} busy={busy} onSave={waiverCalendar=>act(s=>({...s,setup:{...s.setup,waiverCalendar}}))}/>}
  {!game||game.phase==='setup'?<USSetupForm key={`${game?.seed??'new'}:${loadedRevision}`} initial={game?.phase==='setup'?game:null} busy={busy||!store} onCommit={commit}/>:game.phase==='history'?<USHistoryView history={game.history} busy={busy} onResume={()=>void perform(historyLoop).catch(()=>undefined)} onPause={()=>{pauseHistory.current=true;setNotice(t('port.us.history.pausing'))}}/>:game.phase==='expansion'?<USExpansionDraft session={game.expansion} personnel={game.personnel} clubs={game.clubs} userClub={game.userClub} busy={busy}
   onOrder={choice=>act(s=>s.phase==='expansion'?{...s,expansion:chooseExpansionOrder(s.expansion,s.userClub,choice)}:s)}
   onProtection={()=>act(s=>s.phase==='expansion'?{...s,expansion:automaticProtection(s.expansion,s.personnel)}:s)}
   onPick={id=>act(s=>{if(s.phase!=='expansion')return s;if(s.winterContext)return pickUSLiveExpansion(s,s.userClub,id);const result=commitExpansionPick(s.expansion,s.personnel,s.userClub,id);return {...s,expansion:result.session,personnel:result.personnel};})}
   onComputer={()=>act(s=>{if(s.phase!=='expansion')return s;if(!s.expansion.orderChoice)return {...s,expansion:chooseExpansionOrder(s.expansion,s.expansion.coinWinner,'first')};const club=nextExpansionClub(s.expansion)!;const p=availableExpansionPlayers(s.expansion).sort((a,b)=>keepValue(s.personnel.players[b.id]!,s.expansion.year)-keepValue(s.personnel.players[a.id]!,s.expansion.year)||a.id.localeCompare(b.id,'en'))[0];if(!p)throw new Error(t('port.us.app.invalid'));if(s.winterContext)return pickUSLiveExpansion(s,club,p.id);const result=commitExpansionPick(s.expansion,s.personnel,club,p.id);return {...s,expansion:result.session,personnel:result.personnel};})}
   onComplete={()=>act(s=>s.phase==='expansion'?(s.winterContext?completeUSLiveExpansion(s):completeUSExpansion(s,`${s.setup.foundingYear}-11-18`)):s)}/>:game.phase==='offseason'?<><USWinterEvents state={game} busy={busy} names={names} onAction={progressAction}/><USOffseasonView state={game} busy={busy} names={names}
    onReview={(id,choice)=>act(s=>s.phase==='offseason'?reviewUSContract(s,id,choice):s)}
    onReviewAll={()=>act(s=>s.phase==='offseason'?reviewAllUSContracts(s):s)}
    onMajorOffer={(id,offer)=>act(s=>s.phase==='offseason'?{...s,offseason:submitUSOffseasonMajorOffer(s.offseason,id,offer)}:s)}
    onMinorOffer={(id,offer)=>act(s=>s.phase==='offseason'?{...s,offseason:submitUSOffseasonMinorOffer(s.offseason,id,offer)}:s)}
    onOpenMarket={()=>progressAction({type:'winter',command:game.winter?'advance':'prepare'})}
    onAdvance={()=>progressAction({type:'winter',command:'advance'})}
    onNextYear={game.winter?.opening?.stage==='ready'?()=>progressAction({type:'winter',command:'openSeason'}):undefined}/></>:<>
    {game.phase==='foundingSeason'&&<p class="notice">{t('port.us.progress.foundingSeason')}</p>}
    {game.phase==='preparation'&&<p class="notice">{t('port.us.progress.preparationSeason')}</p>}
    <div class="actions"><select aria-label={t('port.us.app.level')} value={level} onChange={e=>setLevel(e.currentTarget.value as USLevel)}>{US_LEVELS.map(l=><option value={l} key={l}>{l==='MLB'?t('port.us.setup.major'):l}</option>)}</select><button type="button" class="primary" disabled={busy||!nextDate||game.season.next===game.season.schedule.length} onClick={()=>progressAction({type:'regular',days:1})}>{t('port.us.app.advance')}</button><button type="button" disabled={busy||!nextDate||game.season.next===game.season.schedule.length} onClick={()=>progressAction({type:'regular',days:7})}>{t('port.us.progress.week')}</button><span>{nextDate??t('port.us.app.seasonOver')}</span></div>
    <p class="muted">{t('port.us.app.progress',{done:game.season.next,total:game.season.schedule.length})}</p>
    <USPlayingFreeAgencyView state={game} busy={busy} names={names} onAction={progressAction}/>
    <USRecruitmentView state={game} busy={busy} names={names} onAction={progressAction}/>
    <USQualificationView season={usSeasonView(game)} busy={busy} names={names} onResolve={date=>act(s=>{if(!('season' in s))return s;const copy=structuredClone(s),view=usSeasonView(copy);captureUSQualification(view,date);copy.season=usSeasonData(view);return copy;})}/>
    <USPostseasonView season={usSeasonView(game)} busy={busy} names={names} onAction={progressAction}/>
    <USMinorPostseasonView season={usSeasonView(game)} names={names}/>
    {canCloseUSPlayingSeason(game)&&<button type="button" class="primary" disabled={busy} onClick={()=>progressAction({type:'closeSeason'})}>{t('port.us.winter.closeSeason')}</button>}
    <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.club')}</th><th>{t('port.us.app.wins')}</th><th>{t('port.us.app.losses')}</th><th>{t('port.us.app.percentage')}</th></tr></thead><tbody>{usStandings({clubs:usSeasonView(game).clubs.filter(c=>level!=='MLB'||!game.season.majorParticipants||game.season.majorParticipants.includes(c.id)),scores:game.season.scores},level).map(c=><tr key={c.id}><td>{names(c.id)}</td><td>{c.w}</td><td>{c.l}</td><td>{(c.w/Math.max(1,c.g)).toFixed(3)}</td></tr>)}</tbody></table></div>
   </>}
  {menu&&store&&<SaveSlots store={store} mode={menu} canSave={!!game} defaultName={game?`${names(game.userClub)} ${game.year}`:''} onSave={save} onLoad={load} onClose={()=>setMenu(null)}/>}
 </main>;
}
