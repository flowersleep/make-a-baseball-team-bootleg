import {getLocale,t} from '../../../i18n';
import type {USRecruitmentCalendar} from '../recruitment-calendar';
import type {USCashLedger} from '../cash-ledger';
import {allocateUSForfeitureRights,usDraftPoolAccountingDates} from '../draft-pool-accounting';

/** Uses saved accounting receipts; viewing this panel never rerolls a draw. */
export function USDraftPoolHistory({calendar,cash,userClub,names}:{calendar:USRecruitmentCalendar;cash:USCashLedger;userClub:string;names:(id:string)=>string}){
 const years=Object.values(calendar.years).filter(y=>y.draft&&y.poolAccounting).sort((a,b)=>b.year-a.year),locale=getLocale();
 if(!years.length)return null;
 const money=(value:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:2}).format(value);
 const allocations=allocateUSForfeitureRights(years.flatMap(y=>y.poolAccounting?.final?[y.poolAccounting.final]:[]));
 return <section class="us-expansion"><h2>{t('port.us.poolHistory.title')}</h2><p class="muted">{t('port.us.poolHistory.help')}</p>
  {years.map(y=>{const r=y.poolAccounting!.final??y.poolAccounting!.initial,dates=usDraftPoolAccountingDates(y.draft!.ordinaryDeadline,`${y.year+1}-07-11`),mine=r?.clubs.find(c=>c.id===userClub),tax=r?.tax,adjustments=(cash.adjustments??[]).filter(a=>a.clubId===userClub&&a.receiptId===`draft-pool-final:${y.year}`);
   return <details key={y.year} open={y===years[0]}><summary>{t('port.us.poolHistory.year',{year:y.year})} · {t(r?.stage==='final'?'port.us.poolHistory.final':r?'port.us.poolHistory.initial':'port.us.poolHistory.pending')}</summary>
    <p>{t('port.us.poolHistory.dates',{initial:dates.initial,final:dates.final})}</p>
    {mine&&<dl class="us-amateur-metrics"><div><dt>{t('port.us.amateur.pool')}</dt><dd>{money(mine.assessment.poolUSD)}</dd></div><div><dt>{t('port.us.amateur.charged')}</dt><dd>{money(mine.assessment.chargedUSD)}</dd></div><div><dt>{t('port.us.amateur.tax')}</dt><dd>{money(mine.assessment.taxCents/100)}</dd></div><div><dt>{t('port.us.poolHistory.credit')}</dt><dd>{tax?money(tax.recipients.includes(userClub)?tax.equalShare.numeratorCents/tax.equalShare.denominator/100:0):t('port.us.poolHistory.pending')}</dd></div></dl>}
    {!!adjustments.length&&<><p>{t('port.us.poolHistory.cash',{amount:money(adjustments.reduce((n,a)=>n+a.usd,0))})}</p><p class="muted">{t('port.us.poolHistory.rounding',{amount:money(adjustments.reduce((n,a)=>n+a.usd-a.exactUSD,0))})}</p></>}
    {tax&&<p>{t('port.us.poolHistory.recipients',{clubs:tax.recipients.map(names).join(' · ')||t('port.us.poolHistory.none')})}</p>}
    {r&&<>{r.rights.length?<div class="table-wrap"><table><thead><tr><th>{t('port.us.poolHistory.from')}</th><th>{t('port.us.poolHistory.to')}</th><th>{t('port.us.poolHistory.selection')}</th></tr></thead><tbody>{r.rights.map(right=>{const allocated=allocations.find(a=>a.id===right.id);return <tr key={right.id}><td>{names(right.fromClub)}</td><td>{names(right.toClub)}</td><td>{t('port.us.poolHistory.pick',{year:allocated?.draftYear??right.firstDraftYear,round:right.round})}</td></tr>})}</tbody></table></div>:<p>{t('port.us.poolHistory.noLosses')}</p>}{r.stage==='initial'&&<p class="muted">{t('port.us.poolHistory.provisional')}</p>}{r.revoked.length>0&&<p>{t('port.us.poolHistory.revoked',{count:r.revoked.length})}</p>}</>}
   </details>;
  })}
 </section>;
}
