import { getLocale } from '../../i18n';
import type { LeagueCurrency } from '../currency';

/** The saved unit is 1,000 USD; fractions retain actual whole-dollar contract amounts. */
const roundStored = (amount: number) => Math.round(amount * 1_000) / 1_000;
export const MLB_CURRENCY: LeagueCurrency & { roundStored: (amount: number) => number } = {
  code: 'USD', storageUnit: 1_000, storagePerUSD: 0.001, roundStored,
  format: (amount, short) => new Intl.NumberFormat(({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' } as const)[getLocale()], {
    style: 'currency', currency: 'USD', maximumFractionDigits: short ? 1 : 0,
    ...(short ? { notation: 'compact' as const } : {}),
  }).format(Math.round(amount * 1_000)),
  offerInput: {
    toInput: amount => amount / 1_000,
    fromInput: value => Number.isFinite(value) ? Math.max(0, roundStored(value * 1_000)) : 0,
    parse: text => {
      const clean = text.trim().replace(/^(?:USD|US\$|\$)\s*/i, '').replace(/[\s,]/g, '').replace(/(?:million(?:USD)?|백만달러|百万ドル|m)$/i, '');
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return null;
      const value = Number(clean); return Number.isFinite(value) ? value : null;
    },
  },
};
