import { nameLocale } from '../i18n';
import type { Locale } from '../i18n';
import resource from '../i18n/profiles/weather.json';

export const weatherMessage = (key: keyof typeof resource, values: Record<string, string | number> = {}, locale: Locale = 'ko'): string =>
  resource[key][nameLocale(locale)].replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token));

/** Locale-neutral amount in canonical saved Korean. No exchange rate or display preference is applied. */
export function nativeWeatherRepairNote(cost: number, storageUnit: number, code: 'KRW' | 'JPY' | 'USD'): string {
  return weatherMessage('repair', { amount: `${code} ${Math.round(cost * storageUnit).toLocaleString('en-US')}` });
}
/** Exact canonical template only; user text and legacy weather text are left unchanged. */
export function projectWeatherRepairNote(text: string, locale: Locale): string {
  const match = /^구장 피해 복구비 (KRW|JPY|USD) ([0-9,]+)가 구단 자금에서 차감되었습니다\.$/.exec(text);
  return match ? weatherMessage('repair', { amount: `${match[1]} ${match[2]}` }, locale) : text;
}
