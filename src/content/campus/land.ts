import { contentMoney } from '../money';
import { cellsOf, type CampusState } from './layout';

/** Approved L5: indefinite use, no renewal rolls, no loss when goodwill falls later. */
export const LEASE = { goodwill: 30, annualShare: .05 } as const;
export interface LandLease { cell: string; from: number; until?: number }
export const landKey = (site: string, x: number, y: number) => `${site}:${x},${y}`;
export function landQuote(s: CampusState, siteId: string, x: number, y: number, goodwill: number, next: number) {
  const site = s.sites.find(p => p.id === siteId), cell = landKey(siteId, x, y);
  const raw = site?.rows[y]?.[x];
  const lease = s.leases?.find(l => l.cell === cell && l.from <= next && (l.until == null || l.until >= next));
  const occupied = s.placements.some(p => p.site === siteId && cellsOf(p).some(([a,b]) => a === x && b === y));
  const valid = Number.isInteger(x) && Number.isInteger(y) && !!site && x >= 0 && y >= 0 && x < site.w && y < site.d;
  const cost = site ? contentMoney(site.cellPrice) : 0;
  return { cell, cost: raw === 's' ? cost : 0, annual: raw === 'c' ? contentMoney((site?.cellPrice ?? 0) * LEASE.annualShare) : 0,
    canBuy: valid && raw === 's' && !s.acquired.includes(cell),
    canLease: valid && raw === 'c' && !s.acquired.includes(cell) && !lease && goodwill >= LEASE.goodwill,
    canReturn: !!lease && !occupied, kind: raw, occupied };
}

export function leaseUpkeep(s: CampusState, season: number): number {
  return (s.leases ?? []).filter(l => l.from <= season && (l.until == null || l.until >= season))
    .reduce((sum,l) => sum + contentMoney((s.sites.find(site => l.cell.startsWith(`${site.id}:`))?.cellPrice ?? 0) * LEASE.annualShare), 0);
}
