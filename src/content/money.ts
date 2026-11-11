import { leagueProfile, profileOf } from '../rules/profile';

/** Catalog amounts are KRW 10,000. Use the game's fixed profile conversion, never live FX. */
export function contentMoney(amount: number): number {
  const currency = leagueProfile().currency, KBO_CURRENCY = profileOf('kbo').currency;
  if (currency.code === KBO_CURRENCY.code) return amount;
  return (currency.roundStored ?? Math.round)(amount / KBO_CURRENCY.storagePerUSD * currency.storagePerUSD);
}
