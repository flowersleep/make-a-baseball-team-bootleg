/* The GM background (gm-profile.ts) changes the club once, when the GM takes office, and never twice. */
import { expect, it } from 'vitest';
import { applyGmOrigin, defaultGm, GM_ORIGINS, GM_ORIGIN_ORDER, validGm } from '../src/league/gm-profile';
import type { ExpansionSettings, LeagueState } from '../src/league/state';

const club = () => ({ user: { trust: 50, industry: 50, fund: 100000, payrollBudget: 50000, support: 20000, equipment: [] as string[] } }) as unknown as LeagueState;
const settings = (origin: (typeof GM_ORIGIN_ORDER)[number]) => ({ gm: { ...defaultGm(), name: 'Kim', origin } }) as unknown as ExpansionSettings;

it('applies every background once and clamps trust and reputation', () => {
  for (const origin of GM_ORIGIN_ORDER) {
    const s = club(), e = GM_ORIGINS[origin];
    applyGmOrigin(s, settings(origin));
    expect(s.user!.trust).toBe(Math.max(0, Math.min(100, 50 + e.trust)));
    expect(s.user!.fund).toBe(Math.round(100000 * e.fund));
    expect(s.user!.payrollBudget).toBe(Math.round(50000 * e.payroll));
    for (const id of e.equipment ?? []) expect(s.user!.equipment).toContain(id);
    const once = JSON.stringify(s.user);
    applyGmOrigin(s, settings(origin));
    expect(JSON.stringify(s.user)).toBe(once);
  }
});

it('makes the ordinary background the hardest start', () => {
  const ordinary = GM_ORIGINS.ordinary;
  expect(ordinary.hardcore).toBe(true);
  for (const origin of GM_ORIGIN_ORDER) if (origin !== 'ordinary') expect(GM_ORIGINS[origin].fund).toBeGreaterThanOrEqual(ordinary.fund);
});

it('leaves the cash of leagues with their own book alone', () => {
  const s = club(); (s as { profileCash?: unknown }).profileCash = { cash: { clubs: {} } };
  applyGmOrigin(s, settings('heir'));
  expect(s.user!.fund).toBe(100000);
  expect(s.user!.trust).toBe(35);
});

it('rejects a broken profile', () => {
  expect(validGm({ ...defaultGm(), age: 12 })).toBe(false);
  expect(validGm({ ...defaultGm(), origin: 'astronaut' })).toBe(false);
  expect(validGm(defaultGm())).toBe(true);
});
