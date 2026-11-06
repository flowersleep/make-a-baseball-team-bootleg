import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { registeredIds, type LeagueState, type UserClub } from '../src/league/state';
import { developmentOfferProblem, developmentOfferValue, noteProfileDevelopmentStart, openProfileDevelopmentRights, reviewProfileDevelopmentRight, setProfileDevelopmentOffer, settleProfileDevelopmentRight, settleProfileDevelopmentRights } from '../src/league/profile-development-rights';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { autoAnnual, checkAnnual, isAnnual, resolveAnnual } from '../src/league/userclub';
import { profileDevelopmentDecision } from '../src/league/profile-development-decision';
import messages from '../src/i18n/profiles/development-rights.json';

const home = 'npb-c01', other = 'npb-p01';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
function fixture() {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.year = 2026; s.phase = 'offseason'; s.profileCalendar = { year: 2026, date: '2026-10-30', completed: [] };
  s.user = { teamId: home, firstTeamYear: 2026, fund: 1_000_000, payrollBudget: 1_000_000, ledger: [], log: [],
    settings: { name: 'T', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'T', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
  const id = s.rosters[home]!.futures[0]!, p = s.players[id]!;
  p.proSince = 2024;
  p.contract = { teamId: home, kind: 'development', signedIn: 2023, signingBonus: 300, salaries: [{ season: 2026, amount: 240 }] };
  return { s, p, id };
}
function open(former = false) {
  const x = fixture(); noteProfileDevelopmentStart(x.s, x.p, former ? '2026-01-01' : '2024-01-01', former ? 2026 : 2024, former);
  if (!former) { openProfileDevelopmentRights(x.s, 2024, '2024-10-30'); openProfileDevelopmentRights(x.s, 2025, '2025-10-30'); }
  const right = openProfileDevelopmentRights(x.s, 2026, '2026-10-30').find((r) => r.id === x.id)!;
  right.offers = {};
  return { ...x, right };
}

it('makes three completed seasons mandatory, preserves year-end pay and requires a new agreement even at the same club', () => {
  const { s, p, id, right } = open();
  expect(right.reason).toBe('three-seasons');
  setProfileDevelopmentOffer(s, right, { teamId: home, kind: 'development', annual: right.ask, offeredOn: '2026-10-30' });
  reviewProfileDevelopmentRight(s, right, '2026-10-30');
  expect(settleProfileDevelopmentRight(s, right, '2026-11-29')).toBe(false);
  expect(p.contract!.signedIn).toBe(2023);
  expect(settleProfileDevelopmentRight(s, right, '2026-11-30')).toBe(true);
  expect(right.outcome).toBe('signed'); expect(s.profileFreeContracts?.find((row) => row.id === id)?.date).toBe('2026-10-30');
  expect(right.guaranteedPay).toEqual({ teamId: home, season: 2026, amount: 240 });
  expect(p.contract!.salaries).toContainEqual({ season: 2026, amount: 240 });
  expect(s.profileDevelopmentTenures?.[id]?.annualFreeContract).toBe(true);
  const after = JSON.stringify(s); expect(settleProfileDevelopmentRight(s, right, '2026-12-01')).toBe(true); expect(JSON.stringify(s)).toBe(after);
});

it('excludes a July first partial season and does not fabricate unknown earlier dates', () => {
  const { s, p, id } = fixture(); noteProfileDevelopmentStart(s, p, '2024-07-01', 2024);
  openProfileDevelopmentRights(s, 2024, '2024-10-30'); openProfileDevelopmentRights(s, 2025, '2025-10-30');
  expect(openProfileDevelopmentRights(s, 2026, '2026-10-30').some((row) => row.id === id)).toBe(false);
  expect(s.profileDevelopmentTenures?.[id]?.observedSeasons).toEqual([2025, 2026]);
  expect(openProfileDevelopmentRights(s, 2027, '2027-10-30').find((row) => row.id === id)?.reason).toBe('three-seasons');
  const unknown = fixture(); unknown.p.proSince = 2010;
  expect(openProfileDevelopmentRights(unknown.s, 2026, '2026-10-30')).toHaveLength(0);
  expect(unknown.s.profileDevelopmentTenures?.[unknown.id]).toMatchObject({ firstSeason: 2026, unknownBefore: true, observedSeasons: [2026] });
  expect(unknown.s.profileDevelopmentTenures?.[unknown.id]?.startedOn).toBeUndefined();
});

it('uses the original value and saved loyalty for optional annual retention, with no forced free contract', () => {
  const { s, p, id, right } = open(true);
  expect(right.reason).toBe('former-registered');
  const own = { teamId: home, kind: 'development' as const, annual: right.ask, offeredOn: '2026-10-30' };
  const rival = { ...own, teamId: other };
  expect(developmentOfferValue(right, own)).toBeGreaterThan(developmentOfferValue(right, rival));
  setProfileDevelopmentOffer(s, right, own); setProfileDevelopmentOffer(s, right, rival, other);
  reviewProfileDevelopmentRight(s, right, '2026-10-30'); settleProfileDevelopmentRight(s, right, '2026-11-30');
  expect(right.outcome).toBe('retained'); expect(p.teamId).toBe(home); expect(s.profileFreeContracts?.some((row) => row.id === id) ?? false).toBe(false);
});

it('allows a better legal registered proposal to win and leaves ordinary FA service eligibility untouched', () => {
  const { s, p, right } = open(true), service = structuredClone(p.service);
  setProfileDevelopmentOffer(s, right, { teamId: home, kind: 'development', annual: right.ask, offeredOn: '2026-10-30' });
  setProfileDevelopmentOffer(s, right, { teamId: other, kind: 'registered', annual: right.ask * 2, offeredOn: '2026-10-30' }, other);
  reviewProfileDevelopmentRight(s, right, '2026-10-30');
  const beforeOther = registeredIds(s, other).length;
  settleProfileDevelopmentRight(s, right, '2026-11-30');
  expect(right.outcome).toBe('signed'); expect(p.teamId).toBe(other); expect(p.contract!.kind).toBe('standard');
  expect(registeredIds(s, other)).toHaveLength(beforeOther + 1); expect(p.service).toEqual(service);
  expect(s.profileDevelopmentTenures?.[p.id]?.annualFreeContract).toBe(false);
});

it('never treats an unreviewed user as passing, and rechecks capacity when a nonbinding proposal is accepted', () => {
  const { s, p, right } = open(true);
  setProfileDevelopmentOffer(s, right, { teamId: other, kind: 'registered', annual: right.ask * 2, offeredOn: '2026-10-30' }, other);
  const before = JSON.stringify(s); expect(settleProfileDevelopmentRight(s, right, '2026-11-30')).toBe(false); expect(JSON.stringify(s)).toBe(before);
  const model = s.players[s.rosters[other]!.active[0]!]!;
  while (registeredIds(s, other).length < 70) {
    const clone = structuredClone(model); clone.id = `full-${registeredIds(s, other).length}`;
    s.players[clone.id] = clone; s.rosters[other]!.third.push(clone.id);
  }
  reviewProfileDevelopmentRight(s, right, '2026-11-01'); settleProfileDevelopmentRight(s, right, '2026-11-30');
  expect(right.values?.[0]?.legal).toBe(false); expect(right.outcome).toBe('released'); expect(p.teamId).toBeNull(); expect(registeredIds(s, other)).toHaveLength(70);
});

it('saves the exact offers and deterministic response across a restart without drawing new random behavior', () => {
  const { s, right } = open(true);
  setProfileDevelopmentOffer(s, right, { teamId: home, kind: 'development', annual: right.ask, offeredOn: '2026-10-30' });
  reviewProfileDevelopmentRight(s, right, '2026-10-30');
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
  settleProfileDevelopmentRight(s, right, '2026-11-30'); settleProfileDevelopmentRight(saved, saved.profileDevelopmentRights![0]!, '2026-11-30');
  expect(JSON.parse(JSON.stringify(saved))).toEqual(JSON.parse(JSON.stringify(s)));
});

it('routes explicit user proposals and no-offer reviews through the existing annual decision flow', () => {
  const { s, id, right } = open(true), decision = profileDevelopmentDecision(s, 2026)!;
  expect(decision).toEqual({ kind: 'developmentRights', year: 2026, ids: [id] }); expect(isAnnual(decision.kind)).toBe(true);
  const before = JSON.stringify(s), recommendation = autoAnnual(s, decision)!;
  expect(JSON.stringify(s)).toBe(before); expect(checkAnnual(s, decision, recommendation)).toBeNull();
  expect(checkAnnual(s, decision, { kind: 'developmentRights', offers: {} })).not.toBeNull();
  s.user!.payrollBudget = 0;
  const pass = { kind: 'developmentRights' as const, offers: { [id]: null } };
  expect(checkAnnual(s, decision, pass)).toBeNull(); resolveAnnual(s, decision, pass);
  expect(right.userReviewedOn).toBe('2026-10-30'); expect(right.offers[home]).toBeUndefined(); expect(right.outcome).toBeUndefined();
  expect(profileDevelopmentDecision(s, 2026)).toBeNull();
  for (const row of Object.values(messages)) for (const locale of ['ko', 'en', 'ja'] as const) expect(row[locale].trim()).not.toBe('');
});

it('finishes an obsolete right from the actual retirement or new registered contract without releasing or charging again', () => {
  const first = open(true); first.p.status = 'retired';
  const retired = structuredClone(first.p);
  expect(settleProfileDevelopmentRight(first.s, first.right, '2026-11-30')).toBe(true);
  expect(first.right).toMatchObject({ outcome: 'superseded', supersededBy: 'retired' }); expect(first.p).toEqual(retired);
  const second = open(); second.p.contract!.kind = 'standard';
  second.p.contract!.salaries.push({ season: 2027, amount: 1000 });
  const contract = structuredClone(second.p.contract);
  expect(settleProfileDevelopmentRight(second.s, second.right, '2026-11-30')).toBe(true);
  expect(second.right).toMatchObject({ outcome: 'superseded', supersededBy: 'new-contract' });
  expect(second.p.contract).toEqual(contract); expect(second.s.profileFreeContracts).toBeUndefined();
});

it('finishes missing players in the annual batch before they can block later years', () => {
  const { s, id, right } = open(true);
  s.profileDevelopmentRights!.push({ ...structuredClone(right), id: 'missing-other-player' });
  delete s.players[id];
  expect(settleProfileDevelopmentRights(s, 2026, '2026-11-30')).toBe(true);
  expect(s.profileDevelopmentRights!.map((row) => row.supersededBy)).toEqual(['missing-player', 'missing-player']);
});

it('lets the user prioritize a registered contract while CPU clubs preserve held rookie places', () => {
  const { s, right } = open(true);
  s.profileDraftRights = {};
  for (const teamId of [home, other]) for (let i = 0; i < 70; i++) {
    const id = `${teamId}-right-${i}`;
    s.profileDraftRights[id] = { id, teamId, draftYear: 2026, selectedOn: '2026-10-22', overall: i + 1, round: 1, kind: 'registered', pathway: 'ordinary', expiresOn: '2027-03-31', state: 'held', bonus: 0 };
  }
  const offer = { teamId: home, kind: 'registered' as const, annual: right.ask, offeredOn: '2026-10-30' };
  expect(developmentOfferProblem(s, right, offer)).toBeNull();
  expect(developmentOfferProblem(s, right, { ...offer, teamId: other })).toBe('roster');
});
