/* The general manager's profile (the user's request): name, age, gender and a background. The
   background's effect is applied once, when the GM takes office (founding or takeover), on values the game already
   has: the owner's trust, the industry reputation, the club's money and payroll budget, and analysis equipment.
   Leagues with their own cash book (NPB, MLB) keep their money as the book says; only trust, reputation and
   equipment move there. Off with the club content. */
import { clubContentEnabled } from '../content/flags';
import type { ExpansionSettings, LeagueState } from './state';

export type GmOrigin = 'player' | 'scout' | 'analyst' | 'parentFront' | 'executive' | 'investor' | 'economist' | 'heir' | 'ordinary';
export type GmGender = 'male' | 'female';

export interface GmProfile {
  name: string;
  age: number;
  gender: GmGender;
  /** Kept for saves; the profile shows initials. */
  portrait: null;
  origin: GmOrigin;
}

export interface OriginEffect {
  /** Added to the owner's trust (0-100). */
  trust: number;
  /** Added to the industry reputation (club-standing.ts). */
  industry: number;
  /** × the club's fund, the payroll budget and the owner's yearly support. */
  fund: number;
  payroll: number;
  support: number;
  /** Analysis equipment installed on arrival (content/data/equipment.ts ids). */
  equipment?: string[];
  /** Hardcore: shown with a warning in the setup. */
  hardcore?: true;
}

export const GM_ORIGINS: Record<GmOrigin, OriginEffect> = {
  player: { trust: 5, industry: 12, fund: 1, payroll: 1, support: 1 },
  scout: { trust: 3, industry: 8, fund: 1, payroll: 1, support: 1, equipment: ['portableTracker'] },
  analyst: { trust: 0, industry: 4, fund: 1, payroll: 1, support: 1, equipment: ['portableTracker', 'batSensor'] },
  parentFront: { trust: 15, industry: 0, fund: 1, payroll: 1, support: 1.05 },
  executive: { trust: -5, industry: -5, fund: 1.15, payroll: 1, support: 1 },
  investor: { trust: -3, industry: -5, fund: 1.25, payroll: 0.95, support: 0.9 },
  economist: { trust: 0, industry: -3, fund: 1, payroll: 1.1, support: 1 },
  heir: { trust: -15, industry: -10, fund: 1.6, payroll: 1.15, support: 1.3 },
  ordinary: { trust: -20, industry: -20, fund: 0.7, payroll: 0.85, support: 0.7, hardcore: true },
};

export const GM_ORIGIN_ORDER: readonly GmOrigin[] = ['player', 'scout', 'analyst', 'parentFront', 'executive', 'investor', 'economist', 'heir', 'ordinary'];

export const defaultGm = (): GmProfile => ({ name: '', age: 40, gender: 'male', portrait: null, origin: 'parentFront' });

export function validGm(gm: unknown): gm is GmProfile {
  const g = gm as GmProfile | undefined;
  return !!g && typeof g.name === 'string' && g.name.length <= 20 && Number.isInteger(g.age) && g.age >= 25 && g.age <= 75 &&
    (g.gender === 'male' || g.gender === 'female') &&
    GM_ORIGIN_ORDER.includes(g.origin);
}

/** Once, as the GM takes office: the background's effect on the club the GM now runs. */
export function applyGmOrigin(s: LeagueState, settings: ExpansionSettings): void {
  if (!clubContentEnabled() || !s.user || !settings.gm || s.user.gmApplied) return;
  if (!validGm(settings.gm)) return;
  const e = GM_ORIGINS[settings.gm.origin];
  const u = s.user;
  u.trust = Math.max(0, Math.min(100, (u.trust ?? 50) + e.trust));
  u.industry = Math.max(0, Math.min(100, (u.industry ?? 50) + e.industry));
  if (!s.profileCash) {
    u.fund = Math.round(u.fund * e.fund);
    u.payrollBudget = Math.round(u.payrollBudget * e.payroll);
    if (u.support !== undefined) u.support = Math.round(u.support * e.support);
  }
  for (const id of e.equipment ?? []) if (!(u.equipment ?? []).includes(id)) (u.equipment ??= []).push(id);
  u.gmApplied = settings.gm.origin;
}
