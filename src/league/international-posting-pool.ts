import type { LeaguePostingMarketPolicy } from '../rules/posting-market';
import type { OverseasClub } from './overseas-clubs';
import { addCalendarDays } from './profile-calendar';

export interface InternationalPostingReceipt {
  id: string; playerId: string; clubId: string; signedOn: string; bonusUSD: number; chargedUSD: number; releaseFeeUSD: number;
}
export interface InternationalPostingPeriod {
  year: number;
  basis: 'DI1-P-pool100';
  clubs: Record<string, { initialUSD: number; reservedUSD: number; chargedUSD: number }>;
  receipts: InternationalPostingReceipt[];
}
/** A newly simulated period, not a reconstruction of real clubs' remaining cash or commitments. */
export function createPostingPeriod(year: number, clubs: readonly OverseasClub[], policy: LeaguePostingMarketPolicy): InternationalPostingPeriod {
  if (!Number.isInteger(year) || clubs.length !== 30 || new Set(clubs.map((club) => club.id)).size !== 30) throw new Error('Invalid international posting pool identities');
  return { year, basis: 'DI1-P-pool100', clubs: Object.fromEntries(clubs.map((club) => {
    const initialUSD = policy.international.pools[club.poolClass];
    return [club.id, { initialUSD, reservedUSD: Math.floor(initialUSD * (1 - policy.international.availableShare)), chargedUSD: 0 }];
  })), receipts: [] };
}
export function postingPoolRemaining(period: InternationalPostingPeriod, clubId: string): number {
  const club = period.clubs[clubId];
  if (!club) throw new Error('Unknown overseas pool owner');
  return club.initialUSD - club.reservedUSD - club.chargedUSD;
}
/** Validate before mutating. The receipt ID also prevents repeated save/load settlement. */
export function chargePostingPool(period: InternationalPostingPeriod, receipt: InternationalPostingReceipt, policy: LeaguePostingMarketPolicy): void {
  addCalendarDays(receipt.signedOn, 0);
  const same = period.receipts.find((row) => row.id === receipt.id);
  if (same) {
    if (JSON.stringify(same) !== JSON.stringify(receipt)) throw new Error('Posting receipt conflicts with a settled transaction');
    return;
  }
  const prefix = String(period.year), opening = `${prefix}-${policy.international.opening}`, closing = `${prefix}-${policy.international.closing}`;
  const charge = receipt.bonusUSD <= policy.international.exemptBonusMaximum ? 0 : receipt.bonusUSD;
  if (!Number.isSafeInteger(receipt.bonusUSD) || receipt.bonusUSD < 0 || !receipt.id || !receipt.playerId || receipt.signedOn < opening || receipt.signedOn > closing
    || receipt.chargedUSD !== charge || receipt.releaseFeeUSD !== Math.round(receipt.bonusUSD * policy.international.minorFeeRate)
    || charge > postingPoolRemaining(period, receipt.clubId) || period.receipts.some((row) => row.playerId === receipt.playerId)) throw new Error('Invalid international posting settlement');
  period.clubs[receipt.clubId]!.chargedUSD += charge;
  period.receipts.push({ ...receipt });
}
