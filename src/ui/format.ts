import { currency } from '../rules/profile';
import { k as __i18n_k } from '../i18n/index';
import { isPitcherRole, ROLE_LABELS, type AmateurRecord, type Role } from '../draftroom';
import type { Player } from '../model/types';
import { MANWON_PER_USD } from '../league/contracts';
import { usd } from '../league/foreign';
import { loadDisplay } from './display';
import { priceLevel } from '../league/pricelevel';

export const roleLabel = (role: Role) => ROLE_LABELS[role];

export const handedness = (p: Pick<Player, 'throws' | 'bats'>) => __i18n_k("ui.format.handedness.0fdaea08", { throws: p.throws, bats: p.bats });

const num = (x: unknown) => (typeof x === 'number' ? x : 0);
const rate = (x: unknown) => (typeof x === 'number' ? x.toFixed(3).replace(/^0/, '') : '-');

export function innings(outs: number) {
  return `${Math.floor(outs / 3)}${outs % 3 ? `.${outs % 3}` : ''}`;
}

/** One-line amateur record, e.g. "21경기 66.1이닝 5승 평균자책점 2.58 탈삼진 75 볼넷 19". */
export function recordLine(r: AmateurRecord) {
  if (r.kind === 'pitcher') {
    const era = typeof r.era === 'number' ? r.era.toFixed(2) : '-';
    return __i18n_k("ui.format.recordLine.63774e36", { games: r.games, innings: innings(num(r.outs)), num: num(r.wins), era: era, num2: num(r.k), num3: num(r.bb) });
  }
  return __i18n_k("ui.format.recordLine.c622e7fe", { games: r.games, rate: rate(r.avg), rate2: rate(r.ops), num: num(r.hr), num2: num(r.rbi), num3: num(r.sb) });
}

export const toolKeysFor = (role: Role) =>
  isPitcherRole(role) ? (['stuff', 'command', 'breaking', 'stamina'] as const) : (['contact', 'power', 'speed', 'defense', 'eye'] as const);

export const militaryLabel = { pending: __i18n_k("ui.format.militaryLabel.pending.90125b88"), serving: __i18n_k("ui.format.militaryLabel.serving.9a692056"), served: __i18n_k("ui.format.militaryLabel.served.2c31bd1f"), exempt: __i18n_k("ui.format.militaryLabel.exempt.882fd3b5") } as const;

// 2.0.19 (pricelevel.ts): the year whose prices a nominal amount shows at (the season on screen, App.tsx).
let moneyYear = 2026;
export const setMoneyYear = (year: number) => {
  moneyYear = year;
};
/** The price level an amount shows at: 1 in today's won, the year's in nominal won. */
export function shownLevel(year = moneyYear): number {
  const p = loadDisplay();
  return p.money === 'nominal' ? priceLevel(year, p.inflation / 100) : 1;
}
const nominal = (manwon: number, year?: number) => Math.round(manwon * shownLevel(year));

export { WON_PER_YEN } from '../rules/profiles/kbo-currency';

/** 만 원 amounts in a tight space: "64.6억", "3,000만". */
export const moneyShort = (real: number, year?: number) => currency().format(nominal(real, year), true, loadDisplay().currency);

/** 2.0.60 (the user's request: 외국인 계약금을 매번 환율로 계산하기 불편): US dollars and, beside them, what they come to
    at the game's rate (MANWON_PER_USD) in the money the screen shows — "85만 달러 (≈11.9억)". Dollars alone when the
    display is in dollars. */
export const wonOfUsd = (dollars: number, year?: number) => moneyShort(Math.round(dollars * MANWON_PER_USD), year);
export const usdWon = (dollars: number, year?: number) => (loadDisplay().currency === 'usd' ? usd(dollars) : `${usd(dollars)} (≈${wonOfUsd(dollars, year)})`);

/** 만 원 amounts as "1억 7,500만" / "3,000만". */
/** `year`: the season whose prices a nominal amount shows at (the season on screen if not given). */
export function money(real: number, year?: number) {
  if (!real) return '-';
  return currency().format(nominal(real, year), false, loadDisplay().currency);
}

/** A typed amount in 억 ("12", "12.5", "1,200", "30억"), or null while it is not a number yet (V0.8.1). */
export const parseEok = (text: string): number | null => currency().offerInput.parse(text);
