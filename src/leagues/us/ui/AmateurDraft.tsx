import {useMemo,useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import {currentValue,futureValue,isPitcher} from '../../../league/players';
import {ageOn} from '../../../model/player';
import {availableUSAmateurProspects,nextUSAmateurDraftSlot,usAmateurDraftPool,type USAmateurDraftSession,type USDraftNegotiation} from '../draft-session';
import './expansion.css';
import './amateur.css';

export interface USAmateurDraftProps {
 session:USAmateurDraftSession;userClub:string;names:(id:string)=>string;busy:boolean;
 currentDate:string;ownedCount:number;maximumOwned:number;availableCashUSD:number;
 onPick:(playerId:string|null)=>void;onOffer:(playerId:string,bonusUSD:number)=>void;
 onSign:(playerId:string)=>void;onAdvance:()=>void;
}
const stateKeys={selected:'port.us.amateur.selectedState',counter:'port.us.amateur.counterState',accepted:'port.us.amateur.acceptedState',signed:'port.us.amateur.signedState',refused:'port.us.amateur.refusedState',expired:'port.us.amateur.expiredState'} as const;
const responseKeys={signed:'port.us.amateur.responseSigned',counter:'port.us.amateur.responseCounter',refused:'port.us.amateur.responseRefused'} as const;
/** Presentation only. Session and ownership transactions remain in the caller. */
export function USAmateurDraft({session,userClub,names,busy,currentDate,ownedCount,maximumOwned,availableCashUSD,onPick,onOffer,onSign,onAdvance}:USAmateurDraftProps){
 const [query,setQuery]=useState(''),[kind,setKind]=useState(''),[page,setPage]=useState(0),[selected,setSelected]=useState(''),[talkId,setTalkId]=useState(''),[offers,setOffers]=useState<Record<string,string>>({});
 const locale=getLocale(),name=(id:string)=>session.prospects[id]?.identity.names[locale]??id;
 const currency=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2}).format(n);
 const next=nextUSAmateurDraftSlot(session),myTurn=!!next&&next.clubId===userClub&&next.date===currentDate;
 const pool=usAmateurDraftPool(session,userClub),available=new Set(availableUSAmateurProspects(session));
 const ranked=useMemo(()=>Object.keys(session.prospects).sort((a,b)=>futureValue(session.prospects[b]!.player)-futureValue(session.prospects[a]!.player)||currentValue(session.prospects[b]!.player)-currentValue(session.prospects[a]!.player)||a.localeCompare(b,'en')),[session.prospects]);
 const ranks=useMemo(()=>Object.fromEntries(ranked.map((id,i)=>[id,i+1])),[ranked]);
 const filtered=ranked.filter(id=>available.has(id)&&(!kind||isPitcher(session.prospects[id]!.player)===(kind==='pitcher'))&&(!query||name(id).toLocaleLowerCase().includes(query.toLocaleLowerCase())));
 const pageCount=Math.max(1,Math.ceil(filtered.length/25)),currentPage=Math.min(page,pageCount-1),visible=filtered.slice(currentPage*25,currentPage*25+25),chosen=available.has(selected)?session.prospects[selected]:undefined;
 const mine=Object.values(session.talks).filter(talk=>session.slots.find(s=>s.id===talk.slotId)?.clubId===userClub);
 const talk:USDraftNegotiation|undefined=mine.find(x=>x.playerId===talkId)??mine[0],prospect=talk?session.prospects[talk.playerId]:undefined;
 const offerValue=talk?(offers[talk.playerId]??String(talk.askUSD)):'',offerUSD=Number(offerValue),canOffer=!!talk&&['selected','counter'].includes(talk.status)&&!!prospect&&currentDate<=prospect.signingDeadline&&!session.closed;
 const noRoom=ownedCount>=maximumOwned,noCash=!!talk&&talk.status==='accepted'&&(talk.acceptedUSD??0)>availableCashUSD;
 return <section class="us-expansion us-amateur" aria-busy={busy}>
  <h2>{t('port.us.amateur.title')}</h2><p class="muted">{t('port.us.amateur.intro')}</p>
  <div class="us-expansion-summary"><p>{t('port.us.amateur.date',{date:currentDate})}</p><p>{t('port.us.amateur.progress',{done:session.next,total:session.slots.length})}</p><p>{t('port.us.amateur.room',{owned:ownedCount,limit:maximumOwned})}</p></div>
  <dl class="us-amateur-metrics"><div><dt>{t('port.us.amateur.pool')}</dt><dd>{currency(pool.poolUSD)}</dd></div><div><dt>{t('port.us.amateur.remaining')}</dt><dd>{currency(pool.remainingUSD)}</dd></div><div><dt>{t('port.us.amateur.charged')}</dt><dd>{currency(pool.chargedUSD)}</dd></div><div><dt>{t('port.us.amateur.cash')}</dt><dd>{currency(availableCashUSD)}</dd></div></dl>
  {pool.overageUSD>0&&<p>{t('port.us.amateur.tax')}: {currency(pool.taxCents/100)}</p>}{pool.forfeitures.length>0&&<p>{t('port.us.amateur.forfeit',{count:pool.forfeitures.length})}</p>}
  {next?<section class="us-expansion-decision"><h3>{t('port.us.amateur.turn',{round:next.round,overall:next.overall,club:names(next.clubId)})}</h3><p>{t('port.us.amateur.slot')}: {currency(next.slotUSD)}</p>{next.round>10&&<p class="muted">{t('port.us.amateur.noSlot')}</p>}{next.date>currentDate&&<p>{t('port.us.amateur.scheduled',{date:next.date})}</p>}{!myTurn&&<button type="button" disabled={busy} onClick={onAdvance}>{t(next.date>currentDate?'port.us.amateur.nextDate':'port.us.amateur.advance')}</button>}</section>:<p role="status">{t(session.closed?'port.us.amateur.closed':'port.us.amateur.selectionDone')}</p>}
  {next&&<>
   <div class="row-actions us-expansion-filters"><label>{t('port.us.amateur.search')}<input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label><label>{t('port.us.amateur.position')}<select value={kind} onChange={e=>{setKind(e.currentTarget.value);setPage(0)}}><option value="">{t('port.us.expansion.all')}</option><option value="pitcher">{t('port.us.expansion.pitcher')}</option><option value="hitter">{t('port.us.expansion.hitter')}</option></select></label></div>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.amateur.rank')}</th><th>{t('port.us.amateur.player')}</th><th>{t('port.us.amateur.age')}</th><th>{t('port.us.amateur.current')}</th><th>{t('port.us.amateur.future')}</th><th>{t('port.us.amateur.details')}</th></tr></thead><tbody>{visible.map(id=>{const p=session.prospects[id]!.player;return <tr key={id}><td>{ranks[id]}</td><td>{name(id)} <span class="muted">{p.position??p.role}</span></td><td>{ageOn(p.birthday,currentDate)}</td><td>{p.scouting.current}</td><td>{p.scouting.futureValue}</td><td><button type="button" disabled={busy} aria-pressed={selected===id} onClick={()=>setSelected(id)}>{t('port.us.amateur.details')}</button></td></tr>})}</tbody></table></div>
   {!filtered.length&&<p>{t('port.us.amateur.none')}</p>}<div class="actions"><button type="button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>{t('port.us.expansion.previous')}</button><span>{t('port.us.expansion.page',{page:currentPage+1,pages:pageCount})}</span><button type="button" disabled={currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}>{t('port.us.expansion.next')}</button></div>
   {chosen&&<section class="us-expansion-decision"><h3>{name(chosen.player.id)}</h3><p>{t('port.us.amateur.current')}: {chosen.player.scouting.current} · {t('port.us.amateur.future')}: {chosen.player.scouting.futureValue}</p><button type="button" class="primary" disabled={busy||!myTurn} onClick={()=>onPick(chosen.player.id)}>{t('port.us.amateur.pick')}</button></section>}
   {myTurn&&<div class="us-amateur-pass"><p class="muted">{t('port.us.amateur.passHelp')}</p><button type="button" disabled={busy} onClick={()=>onPick(null)}>{t('port.us.amateur.pass')}</button></div>}
  </>}
  <h3>{t('port.us.amateur.talks')}</h3>{!mine.length?<p class="muted">{t('port.us.amateur.noTalks')}</p>:<div class="table-wrap"><table><thead><tr><th>{t('port.us.amateur.player')}</th><th>{t('port.us.amateur.ask')}</th><th>{t('port.us.amateur.deadline')}</th><th>{t('port.us.amateur.status')}</th><th>{t('port.us.amateur.review')}</th></tr></thead><tbody>{mine.map(x=><tr key={x.playerId}><td>{name(x.playerId)}</td><td>{currency(x.askUSD)}</td><td>{session.prospects[x.playerId]!.signingDeadline}</td><td>{t(stateKeys[x.status])}</td><td><button type="button" disabled={busy} aria-pressed={talk?.playerId===x.playerId} onClick={()=>setTalkId(x.playerId)}>{t('port.us.amateur.review')}</button></td></tr>)}</tbody></table></div>}
  {talk&&prospect&&<section class="us-expansion-decision" aria-live="polite"><h3>{name(talk.playerId)} · {t(stateKeys[talk.status])}</h3><p>{t('port.us.amateur.deadline')}: {prospect.signingDeadline}</p>{talk.offers.map((offer,i)=><p key={i}>{t('port.us.amateur.response',{amount:currency(offer.offerUSD),result:t(responseKeys[offer.result])})}</p>)}
   {canOffer&&<div class="actions"><label>{t('port.us.amateur.offer')}<input type="number" min="0" step="1" value={offerValue} disabled={busy} onInput={e=>setOffers({...offers,[talk.playerId]:e.currentTarget.value})}/></label><button type="button" class="primary" disabled={busy||offerValue.trim()===''||!Number.isSafeInteger(offerUSD)||offerUSD<=0} onClick={()=>onOffer(talk.playerId,offerUSD)}>{t('port.us.amateur.submit')}</button><button type="button" disabled={busy} onClick={()=>onOffer(talk.playerId,0)}>{t('port.us.amateur.withdraw')}</button></div>}
   {talk.status==='accepted'&&<><p>{t('port.us.amateur.accepted',{amount:currency(talk.acceptedUSD!)})}</p>{noRoom&&<p class="us-amateur-notice">{t('port.us.amateur.noRoom')}</p>}{noCash&&<p class="us-amateur-notice">{t('port.us.amateur.noCash')}</p>}<button type="button" class="primary" disabled={busy||noRoom||noCash||currentDate>prospect.signingDeadline||session.closed} onClick={()=>onSign(talk.playerId)}>{t('port.us.amateur.sign')}</button></>}
   {talk.status==='signed'&&<p>{t('port.us.amateur.signed',{date:talk.signedOn!,amount:currency(talk.acceptedUSD!)})}</p>}{currentDate>prospect.signingDeadline&&talk.status!=='signed'&&<p>{t('port.us.amateur.expired')}</p>}
  </section>}
  {!next&&!session.closed&&<button type="button" disabled={busy} onClick={onAdvance}>{t('port.us.amateur.nextDate')}</button>}
  {session.compensation.some(c=>c.clubId===userClub)&&<p>{t('port.us.amateur.compensation',{count:session.compensation.filter(c=>c.clubId===userClub).length})}</p>}
  {session.picks.length>0&&<details class="us-expansion-history"><summary>{t('port.us.amateur.history')}</summary><ol>{session.picks.map(p=>{const slot=session.slots.find(s=>s.id===p.slotId)!;return <li key={p.slotId}>{slot.overall} · {names(slot.clubId)} · {p.playerId?name(p.playerId):t('port.us.amateur.passed')}</li>})}</ol></details>}
 </section>;
}
