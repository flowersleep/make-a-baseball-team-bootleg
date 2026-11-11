import { k, t, displayText, type MessageKey, type Values } from '../i18n';
import { leagueId } from '../league/era';
import { budgetFor, foundingRisks } from '../league/expansion';
import { storedFromUsd } from '../league/contracts';
import { OFFSEASON } from '../league/tuning';
import { leagueProfile } from '../rules/profile';
import type { ExpansionSettings } from '../league/state';
import { money } from './format';
import { mlbSelectionText } from './mlb-selection';
import { selectionText } from './profile-selection';

const keys: Partial<Record<MessageKey, Parameters<typeof selectionText>[0] & Parameters<typeof mlbSelectionText>[0]>> = {
  'ui.newGame.newGame.f0854faa':'foundingTitle',
  'ui.newGame.newGame.e24b6970':'foundingIntro',
  'ui.newGame.newGame.71274c51':'entryContribution',
  'ui.next.newGame.text.63088f52':'contributionLabel',
  'ui.newGame.newGame.d98092a4':'preparationIntro',
  'ui.newGame.newGame.e5593665':'quickHelp',
  'ui.newGame.newGame.a37f4d2d':'preparationChoice',
  'ui.newGame.newGame.9e3ece5f':'preparationHelp',
  'ui.newGame.newGame.603e6670':'fees',
  'ui.next.newGame.text.51439b09':'farm',
  'ui.next.newGame.text.c8ed7f00':'receipt',
  'ui.next.newGame.text.8ba1ac8b':'receiptPreparation',
  'ui.next.newGame.text.307b2df9':'rookieSeparate',
};
function projection(key: MessageKey, values?: Values) {
  const mapped=keys[key];
  if (leagueId() === 'mlb' && mapped) {
    const params = Object.fromEntries(Object.entries(values ?? {}).map(([name,value]) => [name,String(value)]));
    return mapped === 'fees' ? mlbSelectionText('fees', {fee:money(leagueProfile().expansion.entryFee)}) : mlbSelectionText(mapped, params);
  }
  if(leagueId()==='npb' && mapped==='fees') {
    const p=leagueProfile();
    return selectionText(mapped,{deposit:money(p.expansion.deposit),contribution:money(p.expansion.developmentFund.min),fee:money(p.expansion.entryFee),years:String(p.founding!.depositReturnAfter)});
  }
  return leagueId()==='npb' && mapped ? selectionText(mapped,Object.fromEntries(Object.entries(values??{}).map(([name,value])=>[name,String(value)]))) : null;
}
export const profileFoundingT=(key:MessageKey,values?:Values)=>projection(key,values)??t(key,values);
export const profileFoundingK=(key:MessageKey,values?:Values)=>projection(key,values)??k(key,values);
/** A display-only correction of the original KRW risk line; calculation and saved rules stay unchanged. */
export function profileFoundingRisks(settings: ExpansionSettings): string[] {
  const lines=foundingRisks(settings);
  if (leagueId() === 'mlb') return lines.slice(1).map((line) => line === k('league.expansion.foundingRisks.7e610145') ? mlbSelectionText('preparationRisk') : displayText(line));
  if(leagueId()!=='npb')return lines;
  const b=budgetFor(settings), foreign=storedFromUsd(OFFSEASON.foreign.newReserveUSD*(leagueProfile().registration?.foreign.cpuRecruitingTarget??3));
  return [selectionText('foreignBudget',{foreign:money(foreign),budget:money(b.payrollBudget),share:String(Math.round(foreign/b.payrollBudget*100))}),...lines.slice(1).map((line)=>line===k('league.expansion.foundingRisks.7e610145')?selectionText('preparationRisk'):displayText(line))];
}
