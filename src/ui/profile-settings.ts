import resource from '../i18n/profiles/npb-settings.json';
import { getDisplayLocale as getLocale } from '../i18n';
import { profileOf } from '../rules/profile';
import type { LeagueState } from '../league/state';

export const profileSettingsText=(key:keyof typeof resource,values:Record<string,string|number>={})=>
  resource[key][getLocale()].replace(/\{(\w+)\}/g,(token,name:string)=>String(values[name]??token));

/** Visibility only. Existing game actions and the persisted option values are not changed. */
export function profileSettingsVisibility(state: Pick<LeagueState,'league'>) {
  const p=profileOf(state.league??'kbo');
  return {
    veteran: p.registration?.foreign.domesticAfterSeasons === undefined,
    developmentForeign: !p.registration,
    capForfeit: !!p.rules.salaryCap,
    foreignFa: p.contracts?.fa.foreignEligibility === undefined,
    conditions: p.id === 'kbo',
    postingUnlimited: !Number.isFinite(p.rules.posting?.perClubPerWinter??0),
    foreignDomesticSeasons: p.registration?.foreign.domesticAfterSeasons,
  };
}
