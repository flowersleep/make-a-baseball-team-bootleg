import {useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USGameState} from '../state';
import type {USFAOffer} from '../free-agency';
import type {USMinorFAOffer} from '../minor-free-agency';
import {pendingUSOffseasonDecisions} from '../offseason-session';
import {MINOR_LEVELS,type MinorLevel} from '../types';
import {ServiceTime} from './ServiceTime';
import {USAwardsView} from './Awards';

interface Props {
 state:Extract<USGameState,{phase:'offseason'}>;busy:boolean;names:(id:string)=>string;
 onReview:(id:string,choice:'suggested'|'nonTender')=>void;onReviewAll:()=>void;
 onMajorOffer:(id:string,offer:USFAOffer)=>void;onMinorOffer:(id:string,offer:USMinorFAOffer)=>void;
 onOpenMarket?:()=>void;onAdvance?:()=>void;onNextYear?:()=>void;
 context?:'winter'|'playing';
}
export function USOffseasonView({state,busy,names,onReview,onReviewAll,onMajorOffer,onMinorOffer,onOpenMarket,onAdvance,onNextYear,context='winter'}:Props){
 const [availableOnly,setAvailableOnly]=useState(!!state.offseason.market?.continuation);
 const [club,setClub]=useState(state.userClub),[query,setQuery]=useState(''),[page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null),[tab,setTab]=useState<'major'|'minor'>('major');
 const [years,setYears]=useState(1),[annual,setAnnual]=useState(780000),[bonus,setBonus]=useState(0),[noTrade,setNoTrade]=useState(false),[weekly,setWeekly]=useState(1250),[minorLevel,setMinorLevel]=useState<MinorLevel>('AAA'),[guarantee,setGuarantee]=useState(0);
 const locale=getLocale(),o=state.offseason,p=state.personnel,reviewLocked=busy||!!state.winter;
 const playerName=(id:string)=>p.identities[id]?.names[locale]??id;
 const usd=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
 const searched=(id:string)=>!query||playerName(id).toLocaleLowerCase().includes(query.toLocaleLowerCase());
 const plans=o.plans.filter(r=>(!club||r.clubId===club)&&searched(r.id));
 const talks=tab==='major'?o.market?.order??[]:o.minorMarket?.order??[];
 const rows=o.stage==='contracts'?plans.map(r=>r.id):talks.filter(id=>{const talk=tab==='major'?o.market?.talks[id]:o.minorMarket?.talks[id];return searched(id)&&(!availableOnly||talk&&!talk.signed&&!talk.unsigned)}),currentPage=Math.min(page,Math.max(0,Math.ceil(rows.length/40)-1)),visible=rows.slice(currentPage*40,currentPage*40+40);
 const select=(id:string)=>{
  setSelected(id);const major=o.market?.talks[id]?.price,minor=o.minorMarket?.talks[id]?.price;
  if(major){setYears(major.years);setAnnual(major.annualUSD);setBonus(major.bonusUSD);setNoTrade(major.noTrade)}
  if(minor){setYears(minor.seasons);setWeekly(minor.weeklyUSD);setMinorLevel(minor.level);setBonus(minor.bonusUSD);setGuarantee(minor.terminationGuaranteeUSD)}
 };
 const talk=selected?(tab==='major'?o.market?.talks[selected]:o.minorMarket?.talks[selected]):null;
 const awards=state.records.completedSeasons?.find(row=>row.year===state.year)?.awards;
 return <section class="us-expansion" aria-busy={busy}>
  {context==='winter'&&<h2>{t('port.us.winter.title',{year:state.year+1})}</h2>}<p class="muted">{t('port.us.winter.date',{date:state.date})}</p>
  {o.market?.continuation&&<p class="notice" role="status">{t('port.us.winter.dailyHelp')}</p>}
  {o.stage!=='contracts'&&<label><input type="checkbox" checked={availableOnly} onChange={e=>{setAvailableOnly(e.currentTarget.checked);setPage(0)}}/>{t('port.us.winter.availableOnly')}</label>}
  {awards&&<USAwardsView awards={awards} personnel={p} names={names} prospects={state.records.prospects}/>}
  {o.stage==='contracts'?<><p>{t('port.us.winter.reviewHelp')}</p><div class="actions"><button type="button" disabled={reviewLocked} onClick={onReviewAll}>{t('port.us.winter.reviewAll')}</button><button type="button" class="primary" disabled={busy||pendingUSOffseasonDecisions(o).length>0||!onOpenMarket} onClick={onOpenMarket}>{t(state.winter?'port.us.winterEvents.advance':'port.us.winterEvents.prepare')}</button><span>{t('port.us.winter.pending',{count:pendingUSOffseasonDecisions(o).length})}</span></div></>:<><p>{t('port.us.winter.marketHelp')}</p><div class="actions"><button type="button" aria-pressed={tab==='major'} onClick={()=>{setTab('major');setPage(0);setSelected(null)}}>{t('port.us.winter.majorMarket')}</button><button type="button" aria-pressed={tab==='minor'} onClick={()=>{setTab('minor');setPage(0);setSelected(null)}}>{t('port.us.winter.minorMarket')}</button><button type="button" disabled={busy||o.stage==='complete'||!onAdvance} onClick={onAdvance}>{t('port.us.winter.nextRound')}</button></div></>}
  <div class="row-actions us-expansion-filters"><label>{t('port.us.expansion.search')}<input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>{o.stage==='contracts'&&<label>{t('port.us.expansion.club')}<select value={club} onChange={e=>{setClub(e.currentTarget.value);setPage(0)}}><option value="">{t('port.us.expansion.all')}</option>{state.clubs.map(c=><option key={c.id} value={c.id}>{names(c.id)}</option>)}</select></label>}</div>
  <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.winter.status')}</th><th>{t('port.us.expansion.salary')}</th><th>{t('port.us.winter.decision')}</th></tr></thead><tbody>{visible.map(id=>{
   const plan=o.plans.find(r=>r.id===id),major=o.market?.talks[id],minor=o.minorMarket?.talks[id],market=tab==='major'?major:minor,decision=o.decisions[id];
   return <tr key={id}><td><button type="button" onClick={()=>select(id)} aria-pressed={selected===id}>{playerName(id)}</button></td><td>{names(o.stage==='contracts'?plan!.clubId:market!.signed?.clubId??market!.formerClub.clubId)}</td><td>{o.stage==='contracts'?t(`port.us.winter.${plan!.status}`):t(market?.signed?'port.us.winter.signed':market?.unsigned?'port.us.winter.unsigned':'port.us.winter.negotiating')}</td><td>{o.stage==='contracts'?(decision?.action==='renew'?usd(decision.contract.salaries[0]!.majorUSD):decision?.action==='continueMinor'?t('port.us.winter.perWeek',{amount:usd(decision.salary.minorWeeklyUSD)}):plan?.proposal?usd(plan.proposal.majorUSD):'—'):tab==='major'?usd(major!.price.annualUSD):t('port.us.winter.perWeek',{amount:usd(minor!.price.weeklyUSD)})}</td><td>{o.stage==='contracts'?<><span>{decision?t(`port.us.winter.action.${decision.action}`):t('port.us.winter.unreviewed')}</span> <button type="button" disabled={reviewLocked||plan!.clubId!==state.userClub} onClick={()=>onReview(id,'suggested')}>{t('port.us.winter.useProposal')}</button>{['preArbitration','arbitration'].includes(plan!.status)&&<button type="button" disabled={reviewLocked||plan!.clubId!==state.userClub} onClick={()=>onReview(id,'nonTender')}>{t('port.us.winter.nonTender')}</button>}</>:market?.signed?usd(market.signed.offer.bonusUSD):<button type="button" disabled={busy||market?.unsigned} onClick={()=>select(id)}>{t('port.us.winter.offer')}</button>}</td></tr>;
  })}</tbody></table></div>
  {!visible.length&&<p>{t('port.us.expansion.empty')}</p>}
  <div class="actions"><button type="button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>{t('port.us.expansion.previous')}</button><span>{t('port.us.expansion.page',{page:currentPage+1,pages:Math.max(1,Math.ceil(rows.length/40))})}</span><button type="button" disabled={(currentPage+1)*40>=rows.length} onClick={()=>setPage(currentPage+1)}>{t('port.us.expansion.next')}</button></div>
  {selected&&p.careers[selected]&&<section class="us-expansion-decision"><h3>{playerName(selected)}</h3><ServiceTime history={p.careers[selected]!.service}/>{o.stage!=='contracts'&&talk&&!talk.signed&&!talk.unsigned&&<form onSubmit={e=>{e.preventDefault();tab==='major'?onMajorOffer(selected,{years,annualUSD:annual,bonusUSD:bonus,noTrade}):onMinorOffer(selected,{level:minorLevel,weeklyUSD:weekly,seasons:years as 1|2,bonusUSD:bonus,terminationGuaranteeUSD:guarantee})}}><div class="row-actions us-expansion-filters"><label>{t('port.us.winter.years')}<input type="number" min="1" max={tab==='minor'?2:undefined} step="1" required value={years} onInput={e=>setYears(e.currentTarget.valueAsNumber)}/></label>{tab==='major'?<label>{t('port.us.winter.annual')}<input type="number" min="780000" step="1" required value={annual} onInput={e=>setAnnual(e.currentTarget.valueAsNumber)}/></label>:<><label>{t('port.us.app.level')}<select value={minorLevel} onChange={e=>setMinorLevel(e.currentTarget.value as MinorLevel)}>{MINOR_LEVELS.map(l=><option key={l} value={l}>{l}</option>)}</select></label><label>{t('port.us.winter.weekly')}<input type="number" min="710" max="8400" step="1" required value={weekly} onInput={e=>setWeekly(e.currentTarget.valueAsNumber)}/></label></>}<label>{t('port.us.winter.bonus')}<input type="number" min="0" step="1" required value={bonus} onInput={e=>setBonus(e.currentTarget.valueAsNumber)}/></label>{tab==='major'?<label><input type="checkbox" checked={noTrade} onChange={e=>setNoTrade(e.currentTarget.checked)}/>{t('port.us.winter.noTrade')}</label>:<label>{t('port.us.winter.guarantee')}<input type="number" min="0" max="100000" step="1" required value={guarantee} onInput={e=>setGuarantee(e.currentTarget.valueAsNumber)}/></label>}</div><button class="primary" type="submit" disabled={busy||o.stage==='complete'}>{t('port.us.winter.submit')}</button></form>}</section>}
  {o.stage==='complete'&&<button type="button" class="primary" disabled={busy||!onNextYear} onClick={onNextYear}>{t('port.us.winter.nextSeason')}</button>}
 </section>;
}
