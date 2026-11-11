import { nameLocale } from '../i18n';
/** Display-only projections. Never write localized strings into the simulation or saves. */
import { getDisplayLocale as getLocale, t, type Locale } from '../i18n';
import resource from '../i18n/profiles/npb-ui.json';
import { currency, leagueProfile } from '../rules/profile';
import { marketingMaximum, marketingStep } from '../league/fans';

export const npbUi = () => leagueProfile().id === 'npb';
export const npbText = (key: keyof typeof resource, values: Record<string, string | number> = {}, locale: Locale = getLocale()): string =>
  resource[key][locale].replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token));

/** Small prices must retain fractional saved units (e.g. 0.32 ten-thousand yen = 3,200 yen). */
export function nativeTicketPrice(stored: number, locale: Locale = getLocale()): string {
  return new Intl.NumberFormat(locale === 'ko' ? 'ko-KR' : locale === 'ja' ? 'ja-JP' : locale === 'es' ? 'es-419' : 'en-US', {
    style: 'currency', currency: currency().code, maximumFractionDigits: 0,
  }).format(Math.round(stored * currency().storageUnit));
}

/** Preserve the original Korean UI's 50,000 step; profiles use their own actionable step. */
export function marketingChoices(): number[] {
  const step = leagueProfile().economy ? marketingStep() : 50_000;
  return Array.from({ length: Math.floor(marketingMaximum() / step) + 1 }, (_, i) => i * step);
}

/** Keep distribution/core provenance and legacy Korean copy unchanged. */
export const profileDisclaimer = (original: string): string => npbUi() ? npbText('disclaimer')
  : leagueProfile().id === 'mlb' ? t('port.profile.mlb.disclaimer') : original;
