import { k } from '../i18n';
import { clubContentEnabled } from '../content/flags';
import { investmentAnnual,investmentVariable } from './club-investments';
import { closeInsurance,insuranceDue,observeClubInsurance } from './club-insurance';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { PROFILE_CASH_CENTS_PER_NATIVE,profileCashToNative } from './profile-cash-book';
import { profileAcquisitionDate } from './profile-calendar';
import type { LeagueState } from './state';

export function investmentReport(s:LeagueState,year:number){
  if(!clubContentEnabled()||!s.user?.investments?.length)return undefined;
  const saved=s.user.investmentSettlements?.find(r=>r.year===year);if(saved)return saved;
  const annual=investmentAnnual(s,year),fans=s.gate?.[s.user.teamId]?.fans??0;
  const previous=s.clubs?.[s.user.teamId]?.reports.find(r=>r.year===year-1)?.fans??0;
  return {year,income:annual.fixed+investmentVariable(s,year,fans,previous),insurance:insuranceDue(s,year),upkeep:annual.upkeep};
}
/** KBO/NPB use the existing annual operating settlement. MLB fixed items have already used C-month. */
export function settleInvestments(s:LeagueState,year:number):void{
  if(!clubContentEnabled()||!s.user?.investments?.length||s.user.investmentSettlements?.some(r=>r.year===year))return;
  observeClubInsurance(s,profileAcquisitionDate(s));
  const report=investmentReport(s,year)!;
  if(s.profileCash){
    const annual=investmentAnnual(s,year),date=profileAcquisitionDate(s),u=s.user;
    for(const [category,amount] of [['investment-income',report.income-annual.fixed],['insurance',report.insurance]] as const){
      if(!amount)continue;
      // Report totals combine fixed and variable returns in native floating-point units.
      // Settle the computed difference once in cents; keep saved cash validation exact.
      const amountCents=Math.round(amount*PROFILE_CASH_CENTS_PER_NATIVE);
      applyProfileRuntimePayment(s.profileCash,{id:`content:${u.teamId}:${year}:${category}`,kind:'payment',basis:'actual',date,accountingYear:year,
        category,evidenceRef:`club-content:${year}`,toClubId:u.teamId,amountCents});
      u.fund=profileCashToNative(s.profileCash.cash.clubs[u.teamId]!.balanceCents);
      u.ledger.push({year,label:k(category==='insurance'?'port.content.invest.ui.insurance':'port.content.invest.ui.income'),amount:profileCashToNative(amountCents),settlement:true});
    }
  }
  closeInsurance(s,year);
  (s.user.investmentSettlements??=[]).push(report);
}
