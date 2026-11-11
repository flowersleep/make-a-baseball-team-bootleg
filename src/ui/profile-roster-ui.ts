import { getDisplayLocale as getLocale, t } from '../i18n';
import labels from '../i18n/profiles/roster-ui.json';
import { leagueProfile } from '../rules/profile';

export const profileRosterUi = () => leagueProfile().id !== 'kbo';
export const profileFarmLabel = () => t(leagueProfile().terms.farm);
export function profileRosterText(key: keyof typeof labels, values: Record<string, string | number> = {}): string {
  const params: Record<string, string | number> = { farm: profileFarmLabel(), days: leagueProfile().registration?.deregistrationDays ?? '', ...values };
  return labels[key][getLocale()].replace(/\{(\w+)\}/g, (token, name: string) => String(params[name] ?? token));
}
