import {useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USPlayingState} from '../state';
import type {USProgressAction} from '../progression';
import type {USRecruitmentAction} from '../recruitment-actions';
import {nextUSRecruitmentEvent} from '../recruitment-calendar';
import {USAmateurDraft} from './AmateurDraft';
import {USDraftPoolHistory} from './DraftPoolHistory';
import {remainingUSInternationalPool} from '../amateur-rules';
import {leadingUSInternationalOffer} from '../international-session';
import {usCashBalance} from '../cash-ledger';
import {usMinorReleaseQuote} from '../recruitment-transactions';
import {addCalendarDays} from '../calendar';
import './amateur.css';
export function USRecruitmentView({state:s,busy,names,onAction}:{state:USPlayingState;busy:boolean;names:(id:string)=>string;onAction:(a:USProgressAction)=>void}){
 const [tab,setTab]=useState<'international'|'draft'>('international'),[query,setQuery]=useState(''),[page,setPage]=useState(0),[selected,setSelected]=useState(''),[amount,setAmount]=useState(''),[release,setRelease]=useState('');
 const years=Object.values(s.recruitment?.years??{}).sort((a,b)=>b.year-a.year),y=years.find(y=>y.year===s.year)??years[0],locale=getLocale();if(!y||!s.records?.budget)return null;
 const date=s.date??`${s.year}-01-01`,event=nextUSRecruitmentEvent(s.recruitment!),cash=Math.max(0,usCashBalance(s.records.budget.cash,s.userClub)),owned=s.personnel.rights[s.userClub]!.length;
 const clockReady=s.season.liveAdministration?.through===addCalendarDays(date,-1),locked=busy||!clockReady;
 const money=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:2}).format(n);
 const act=(command:USRecruitmentAction['command'],sourceYear=y.year)=>onAction({type:'recruitment',sourceYear,command});
 const advance=()=>event?.date===date?act({kind:'advance'},event.events[0]!.sourceYear):onAction({type:'regular',days:7});
 const market=y.international,prospects=market?Object.keys(market.prospects).filter(id=>!market.signed[id]&&(!query||market.prospects[id]!.identity.names[locale].toLocaleLowerCase().includes(query.toLocaleLowerCase()))):[],pages=Math.max(1,Math.ceil(prospects.length/25)),at=Math.min(page,pages-1),chosen=market?.prospects[selected],bid=market?.offers[selected]?.[s.userClub],leader=market&&chosen?leadingUSInternationalOffer(market,selected):null,bonus=Number(amount),round=y.internationalNegotiations?.dates[y.internationalNegotiations.completed.length];
 const releaseChoices=s.personnel.rights[s.userClub]!.filter(id=>usMinorReleaseQuote(s,id)),releaseQuote=release?usMinorReleaseQuote(s,release):null;
 return <section class="us-amateur">
  <div class="actions"><button type="button" aria-pressed={tab==='international'} onClick={()=>setTab('international')}>{t('port.us.recruitment.international')}</button><button type="button" aria-pressed={tab==='draft'} onClick={()=>setTab('draft')}>{t('port.us.amateur.title')}</button><span>{t('port.us.recruitment.next',{date:event?.date??t('port.us.amateur.closed')})}</span><button type="button" disabled={busy||!event} onClick={advance}>{t('port.us.recruitment.advance')}</button></div>
  {tab==='draft'?<>{years.filter(row=>row.draft&&!row.draft.closed||row.year===s.year).map(row=>row.draft&&<USAmateurDraft key={row.year} session={row.draft} userClub={s.userClub} names={names} busy={locked} currentDate={date} ownedCount={owned} maximumOwned={175} availableCashUSD={cash} onPick={id=>act({kind:'pick',id},row.year)} onOffer={(id,bonusUSD)=>act({kind:'draftOffer',id,bonusUSD},row.year)} onSign={id=>act({kind:'draftSign',id},row.year)} onAdvance={advance}/>)}</>:market&&<section class="us-expansion us-amateur">
   <h2>{t('port.us.recruitment.international')}</h2><p>{t('port.us.recruitment.cadence')}</p><p>{t('port.us.amateur.date',{date})} · {t('port.us.recruitment.nextRound',{date:round??t('port.us.amateur.closed')})}</p>
   <dl class="us-amateur-metrics"><div><dt>{t('port.us.amateur.remaining')}</dt><dd>{money(remainingUSInternationalPool(market.pools[s.userClub]!))}</dd></div><div><dt>{t('port.us.amateur.cash')}</dt><dd>{money(cash)}</dd></div><div><dt>{t('port.us.amateur.status')}</dt><dd>{t('port.us.amateur.room',{owned,limit:175})}</dd></div></dl>
   <p class="muted">{t('port.us.recruitment.offerHelp')}</p>
   {y.internationalAI?.pending.length!>0&&<p class="notice" role="status">{t('port.us.recruitment.pending')}</p>}
   <label>{t('port.us.amateur.search')} <input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.amateur.player')}</th><th>{t('port.us.amateur.current')}</th><th>{t('port.us.amateur.future')}</th><th>{t('port.us.amateur.ask')}</th><th>{t('port.us.amateur.details')}</th></tr></thead><tbody>{prospects.slice(at*25,(at+1)*25).map(id=>{const p=market.prospects[id]!;return <tr key={id}><td>{p.identity.names[locale]}</td><td>{p.player.scouting.current}</td><td>{p.player.scouting.futureValue}</td><td>{money(p.askUSD)}</td><td><button type="button" disabled={busy} aria-pressed={selected===id} onClick={()=>{setSelected(id);setAmount(String(market.offers[id]?.[s.userClub]?.askUSD??p.askUSD))}}>{t('port.us.amateur.details')}</button></td></tr>})}</tbody></table></div>
   <div class="actions"><button type="button" disabled={at===0} onClick={()=>setPage(at-1)}>{t('port.us.expansion.previous')}</button><span>{t('port.us.expansion.page',{page:at+1,pages})}</span><button type="button" disabled={at+1>=pages} onClick={()=>setPage(at+1)}>{t('port.us.expansion.next')}</button></div>
   {chosen&&!market.signed[selected]&&<section class="us-expansion-decision"><h3>{chosen.identity.names[locale]}</h3><p>{t('port.us.amateur.ask')}: {money(bid?.askUSD??chosen.askUSD)}</p>{leader&&<p>{t('port.us.recruitment.leading',{club:names(leader.clubId),amount:money(leader.acceptedUSD!)})}</p>}{bid&&<p>{t(bid.status==='accepted'?'port.us.amateur.acceptedState':bid.status==='counter'?'port.us.amateur.counterState':bid.status==='refused'?'port.us.amateur.refusedState':'port.us.recruitment.withdrawn')}</p>}
    <div class="actions"><label>{t('port.us.amateur.offer')}<input type="number" step="1" min="1" value={amount} onInput={e=>setAmount(e.currentTarget.value)}/></label><button type="button" disabled={locked||market.closed||!!bid&&!['counter','accepted'].includes(bid.status)||!Number.isSafeInteger(bonus)||bonus<1||bonus>cash||bonus>10000&&bonus>remainingUSInternationalPool(market.pools[s.userClub]!)} onClick={()=>act({kind:'internationalOffer',id:selected,bonusUSD:bonus})}>{t('port.us.amateur.submit')}</button><button type="button" disabled={locked||!bid||!['counter','accepted'].includes(bid.status)} onClick={()=>act({kind:'internationalWithdraw',id:selected})}>{t('port.us.amateur.withdraw')}</button></div>
   </section>}
   <details><summary>{t('port.us.recruitment.signings')}</summary><div class="table-wrap"><table><thead><tr><th>{t('port.us.amateur.date',{date:''})}</th><th>{t('port.us.amateur.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.amateur.offer')}</th></tr></thead><tbody>{Object.entries(market.signed).map(([id,row])=><tr key={id}><td>{row.date}</td><td>{market.prospects[id]!.identity.names[locale]}</td><td>{names(row.clubId)}</td><td>{money(row.bonusUSD)}</td></tr>)}</tbody></table></div></details>
  </section>}
  {tab==='draft'&&<USDraftPoolHistory calendar={s.recruitment!} cash={s.records.budget.cash} userClub={s.userClub} names={names}/>}
  {!!releaseChoices.length&&<details class="us-expansion"><summary>{t('port.us.recruitment.roster')}</summary><p>{t('port.us.recruitment.releaseHelp')}</p><label>{t('port.us.amateur.player')} <select value={release} onChange={e=>setRelease(e.currentTarget.value)}><option value="">{t('port.us.recruitment.choose')}</option>{releaseChoices.map(id=><option key={id} value={id}>{s.personnel.identities[id]!.names[locale]}</option>)}</select></label>{releaseQuote&&<><p>{t('port.us.recruitment.termination',{amount:money(releaseQuote.amountUSD)})}</p><button type="button" disabled={locked} onClick={()=>{act({kind:'minorRelease',id:release});setRelease('')}}>{t('port.us.recruitment.release')}</button></>}</details>}
 </section>;
}
