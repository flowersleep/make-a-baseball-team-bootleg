/* The existing KBO formatter and FA input arithmetic, lifted unchanged from ui/format.ts and FaMarket.tsx.
   The caller supplies display settings; this module never reads UI state or changes saved amounts. */
import { k as __i18n_k } from '../../i18n/index';
import { MANWON_PER_USD } from '../../league/contracts';
import { usd } from '../../league/foreign';
import type { LeagueCurrency } from '../currency';

/** 1.7.0: won per yen at the game's fixed rate (dollars: contracts.ts MANWON_PER_USD, 1,400원). */
export const WON_PER_YEN = 9.3;
/** An amount in won (만 원) in the currency the display settings ask for, or null for won. */
function converted(manwon: number, short: boolean, display: 'krw' | 'usd' | 'jpy'): string | null {
  const c = display;
  if (c === 'usd') {
    const dollars = manwon / MANWON_PER_USD;
    if (Math.abs(dollars) < 1e4) return __i18n_k("ui.format.text.cf82e02a", { value: Math.round(dollars).toLocaleString('ko-KR') });
    return short && Math.abs(dollars) >= 1e8 ? __i18n_k("ui.format.text.83e431ea", { value: (dollars / 1e8).toFixed(1).replace(/\.0$/, '') }) : usd(dollars);
  }
  if (c === 'jpy') {
    const yen = (manwon * 1e4) / WON_PER_YEN;
    if (Math.abs(yen) < 1e4) return __i18n_k("ui.format.text.2440e83a", { value: Math.round(yen).toLocaleString('ko-KR') });
    const man = Math.round(yen / 1e4);
    const e = Math.trunc(man / 1e4),
      rest = Math.abs(man % 1e4);
    if (short && e) return __i18n_k("ui.format.text.03eb0232", { value: (man / 1e4).toFixed(1).replace(/\.0$/, '') });
    return e ? (rest ? __i18n_k("ui.format.text.0f58c9d7", { e, value: rest.toLocaleString('ko-KR') }) : __i18n_k("ui.format.text.0459d678", { e })) : __i18n_k("ui.format.text.daa704a4", { value: man.toLocaleString('ko-KR') });
  }
  return null;
}

function format(manwon: number, short: boolean, display: 'krw' | 'usd' | 'jpy'): string {
  if (short) {
    return converted(manwon, true, display) ?? (Math.abs(manwon) >= 10000 ? __i18n_k("ui.format.moneyShort.db0fc332", { value: (manwon / 10000).toFixed(1).replace(/\.0$/, '') }) : __i18n_k("ui.format.moneyShort.cd1481f0", { value: manwon.toLocaleString('ko-KR') }));
  }
  const other = converted(manwon, false, display);
  if (other) return other;
  const eok = Math.floor(manwon / 10000),
    rest = manwon % 10000;
  if (!eok) return __i18n_k("ui.format.money.cd1481f0", { value: rest.toLocaleString('ko-KR') });
  return rest ? __i18n_k("ui.format.money.a0e34170", { eok: eok, value: rest.toLocaleString('ko-KR') }) : __i18n_k("ui.format.money.0b019595", { eok: eok });
}

/** A typed amount in 억 ("12", "12.5", "1,200", "30억"), or null while it is not a number yet (V0.8.1). */
function parseEok(text: string): number | null {
  const t = text.replace(/[,\s억]/g, '');
  if (!/^\d*\.?\d*$/.test(t) || !/\d/.test(t)) return null;
  const x = Number(t);
  return Number.isFinite(x) ? x : null;
}

export const KBO_CURRENCY: LeagueCurrency = {
  storagePerUSD: 0.14,
  code: 'KRW',
  storageUnit: 10_000,
  format,
  offerInput: {
    toInput: (manwon) => Math.round(manwon / 1000) / 10,
    fromInput: (x) => Math.max(0, Math.round((Number.isFinite(x) ? x : 0) * 100) * 100),
    parse: parseEok,
  },
};
