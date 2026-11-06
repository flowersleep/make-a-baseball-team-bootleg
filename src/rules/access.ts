import { k } from '../i18n';
import { rules } from './profile';
import type { LeagueRules } from './types';

export const ruleUnavailable = () => k('port.profile.featureUnavailable');

/** Internal actions may require a feature after their public eligibility check. Missing values are errors,
 * never another league's defaults. Read again at use time, so switching saves cannot retain stale rules. */
export function requiredRule<K extends keyof LeagueRules>(key: K): NonNullable<LeagueRules[K]> {
  const value = rules()[key];
  if (value == null) throw new Error(`League rule not available: ${key}`);
  return value;
}

export function asiaQuotaValue(key: 'asiaQuotaCapUSD' | 'asiaQuotaRaisePerYearUSD' | 'asiaQuotaReplacementsPerYear'): number {
  const f = rules().foreign;
  if (!f?.asiaQuota) return 0;
  const value = f[key];
  if (value == null) throw new Error(`Asia quota rule missing: ${key}`);
  return value;
}

export const militaryServiceOn = () => !!rules().military;
