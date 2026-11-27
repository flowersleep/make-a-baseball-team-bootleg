import { useState } from 'preact/hooks';
import { displayText,t } from '../i18n';
import { AVAILABLE_INVESTMENTS,investmentProblem,investmentReason,investmentSeason,investmentActive,investmentAnnual } from '../league/club-investments';
import { contentMoney } from '../content/money';
import type { Action } from '../league/actions';
import type { LeagueState } from '../league/state';
import { money } from './format';
import { leagueInvestmentCount } from '../league/facility-funding';
import './ClubInvestments.css';
import { MonoGlyph, INVESTMENT_GLYPH } from './MonoGlyph';
type Key=Parameters<typeof t>[0];
const msg=(id:string)=>t(`port.content.invest.ui.${id}` as Key);
export function ClubInvestments({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const [filter,setFilter]=useState('all'),[plan,setPlan]=useState<string[]>([]),year=investmentSeason(league),owned=league.user?.investments??[];
 const selected=AVAILABLE_INVESTMENTS.filter(d=>plan.includes(d.id)),annual=investmentAnnual(league,year);
 const dearest=Math.max(1,...AVAILABLE_INVESTMENTS.map(d=>contentMoney(d.cost)));
 return <section class="club-investments"><h3>{msg('title')}</h3><p class="muted small">{msg('calendar')}</p>
  <label>{msg('filter')} <select value={filter} onChange={e=>setFilter(e.currentTarget.value)}>{['all','asset','subscription','insurance','stake','commercial','community'].map(kind=><option key={kind} value={kind}>{msg(kind==='insurance'?'insuranceKind':kind)}</option>)}</select></label>
  <div class="investment-plan sheet-box"><h4>{msg('plan')}</h4><p>{t('port.content.invest.ui.planTotal',{n:selected.length,cost:money(selected.reduce((n,d)=>n+contentMoney(d.cost),0)),upkeep:money(selected.reduce((n,d)=>n+contentMoney(d.upkeep),0))})}</p><p class="muted small">{t('port.content.invest.ui.currentUpkeep',{year,amount:money(annual.upkeep)})}</p></div>
  <div class="investment-grid content-grid">{AVAILABLE_INVESTMENTS.filter(d=>filter==='all'||filter===d.kind).map(d=>{
   const problem=investmentProblem(league,d.id),latest=[...owned].reverse().find(r=>r.id===d.id),row=latest&&(latest.until===undefined||latest.until>=year||latest.since===year)?latest:undefined,active=row&&investmentActive(row,year);
   return <article class={`investment-card content-card${row&&active?' is-active':problem&&!row?' is-locked':''}`} data-investment={d.id} key={d.id}>
    <div class="content-card-head"><MonoGlyph name={INVESTMENT_GLYPH[d.id]??'dot'}/><h4>{displayText(d.label)}</h4><span class="card-tag">{msg(d.kind==='insurance'?'insuranceKind':d.kind)}</span></div>
    <dl><dt>{msg('cost')}</dt><dd class="num">{money(contentMoney(d.cost))}</dd><dt>{msg('upkeep')}</dt><dd class="num">{money(contentMoney(d.upkeep))}</dd>
     <dt>{msg('starts')}</dt><dd>{row?.readyIn??year+Math.max(0,d.lead-1)}</dd>
     <dt>{t('port.content.compare.investHeading' as Key)}</dt><dd>{t('port.content.compare.invest' as Key,leagueInvestmentCount(league,d.id,contentMoney(d.cost)/dearest,!!(row&&active)) as never)}</dd></dl>
    <ul class="small">{d.returns.fixed!==undefined&&<li>{t('port.content.invest.ui.fixed',{amount:money(contentMoney(d.returns.fixed))})}</li>}
     {d.returns.dividend!==undefined&&<li>{t('port.content.invest.ui.dividend',{amount:money(contentMoney(d.returns.dividend))})}</li>}
     {d.returns.random&&<li>{t('port.content.invest.ui.range',{low:money(contentMoney(d.returns.random.low)),high:money(contentMoney(d.returns.random.high))})}</li>}
     {Object.entries(d.returns.revenue??{}).map(([key,n])=><li key={key}>{msg(`revenue.${key}`)} +{Math.round(n*100)}%</li>)}
     {Object.entries(d.returns.effects??{}).map(([key,n])=><li key={key}>{msg(`effect.${key}`)} {n>0?'+':''}{Math.abs(n)<1?`${Math.round(n*100)}%`:n}</li>)}
     {d.returns.cover&&<li>{msg(d.returns.cover.event==='longInjury'?'injuryNote':'propertyNote')}</li>}
     {d.replaces&&<li>{msg('jetNote')}</li>}
    </ul>
    {row?<p class="small">{row.until!==undefined?t('port.content.invest.ui.ends',{year:row.until+1}):t(active?'port.content.invest.ui.active':'port.content.invest.ui.opens',{year:row.readyIn})}</p>:<label class="small"><input type="checkbox" checked={plan.includes(d.id)} onChange={e=>setPlan(e.currentTarget.checked?[...plan,d.id]:plan.filter(id=>id!==d.id))}/> {msg('selectPlan')}</label>}
    <button disabled={!!problem} onClick={()=>{act({kind:'investment',id:d.id});setPlan(plan.filter(id=>id!==d.id));}}>{msg(row?'owned':'buy')}</button>
    {problem&&!row&&<p class="muted small">{displayText(investmentReason(problem))}</p>}
    {row&&['subscription','insurance'].includes(d.kind)&&<button disabled={league.phase!=='offseason'||row.until!==undefined} onClick={()=>act({kind:'investment',id:d.id,cancel:true})}>{msg(row.until!==undefined?'cancelled':'cancel')}</button>}
   </article>;
  })}</div>
  <p class="muted small">{msg('insuranceNote')}</p>
 </section>;
}
