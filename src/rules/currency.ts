/** Display/input conventions only. Existing KBO saves still store amounts in ten-thousand won. */
export interface LeagueCurrency {
  code: 'KRW' | 'JPY' | 'USD';
  /** Base currency units per saved unit: 10,000 KRW in every existing KBO save. */
  storageUnit: number;
  /** Fixed game exchange rate, in saved units per US dollar; not a live market quote. */
  storagePerUSD: number;
  /** Optional precision for native currency; absence preserves the original integer rounding. */
  roundStored?: (amount: number) => number;
  format: (amount: number, short: boolean, display: 'krw' | 'usd' | 'jpy') => string;
  offerInput: {
    toInput: (amount: number) => number;
    fromInput: (value: number) => number;
    parse: (text: string) => number | null;
  };
}
