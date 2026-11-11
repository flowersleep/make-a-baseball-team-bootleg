import { t,getDisplayLocale as getLocale } from '../i18n';
import type { LeagueState } from '../league/state';

/** Same office table classes and inherited Pretendard font; no separate icon or typography set. */
export function ProfileCashFlow({league}:{league:LeagueState}) {
  const cash=league.profileCash,clubId=league.user?.teamId;
  if(!cash || !clubId) return null;
  const rows=Object.values(cash.months).filter(row=>row.clubId===clubId).sort((a,b)=>b.month.localeCompare(a.month)).slice(0,12);
  const format=new Intl.NumberFormat(({ko:'ko-KR',en:'en-US',ja:'ja-JP',es:'es-419'} as const)[getLocale()],{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
  return <section class="sheet-box">
    <h3>{t('port.profile.cash.monthly.title')}</h3>
    <p class="muted small">{t('port.profile.cash.monthly.description')}</p>
    {rows.length?<>
      <p class="muted small">{t('port.profile.cash.monthly.caption')}</p>
      <div class="table-wrap" tabIndex={0}>
      <table class="record-table report-table" aria-label={t('port.profile.cash.monthly.title')}>
        <thead><tr>
          <th scope="col">{t('port.profile.cash.monthly.month')}</th>
          <th scope="col" class="num">{t('port.profile.cash.monthly.inflow')}</th>
          <th scope="col" class="num">{t('port.profile.cash.monthly.outflow')}</th>
          <th scope="col" class="num">{t('port.profile.cash.monthly.balance')}</th>
          <th scope="col" class="num">{t('port.profile.cash.monthly.available')}</th>
        </tr></thead>
        <tbody>{rows.map(row=><tr key={row.month}>
          <th scope="row">{row.month}<br/><small class="muted">{row.through}</small></th>
          {[row.inflowCents,row.outflowCents,row.closingCents,row.availableCents].map((amount,index)=><td key={index} class={`num${amount<0?' minus':''}`}>{format.format(amount/100)}</td>)}
        </tr>)}</tbody>
      </table>
    </div></>:<p class="muted">{t('port.profile.cash.monthly.empty')}</p>}
  </section>;
}
