import resource from '../../i18n/profiles/npb.json';
import { getLocale } from '../../i18n';
import type { LeagueCurrency } from '../currency';

/** Yen amounts are stored in units of ten thousand yen, independent of display settings. */
function format(amount: number, short: boolean): string {
  const value = Math.round(amount), magnitude = Math.abs(value), sign = value < 0 ? '-' : '';
  const locale = getLocale();
  if (locale === 'en') {
    const yen = value * 10_000;
    if (short && magnitude >= 10_000) return `¥${(yen / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    return `¥${yen.toLocaleString('en-US')}`;
  }
  const unit = resource.currency.unit[locale], man = resource.currency.man[locale], oku = resource.currency.oku[locale];
  if (short && magnitude >= 10_000) return `${sign}${(magnitude / 10_000).toFixed(1).replace(/\.0$/, '')}${oku}${unit}`;
  const high = Math.floor(magnitude / 10_000), low = magnitude % 10_000;
  const parts = [high ? `${high.toLocaleString('en-US')}${oku}` : '', low || !high ? `${low.toLocaleString('en-US')}${man}` : ''].filter(Boolean);
  return `${sign}${parts.join(locale === 'ja' ? '' : ' ')}${unit}`;
}
export const NPB_CURRENCY: LeagueCurrency = {
  // Fixed game assumption: 150 JPY/USD, stored in units of 10,000 JPY.
  storagePerUSD: 0.015,
  code: 'JPY', storageUnit: 10_000, format,
  offerInput: {
    toInput: (amount) => amount / 10_000,
    fromInput: (value) => Number.isFinite(value) ? Math.max(0, Math.round(value * 10_000)) : 0,
    parse: (text) => {
      const stripped = text.trim().replace(/[,\s]/g, '').replace(/(?:억엔?|億円?)$/, '');
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(stripped)) return null;
      const value = Number(stripped); return Number.isFinite(value) ? value : null;
    },
  },
};
