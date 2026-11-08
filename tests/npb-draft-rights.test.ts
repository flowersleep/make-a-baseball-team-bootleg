import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import { registeredIds } from '../src/league/state';
import { openDraft, makePick } from '../src/league/offseason';
import { profileDraftSlots } from '../src/league/profile-draft';
import { draftRightSigningProblem, expireDraftRights, processAgreedDraftRights, signDraftRight } from '../src/league/profile-draft-rights';
import { applyProfileRetention, recommendedRetentionCuts, retentionCandidates } from '../src/league/profile-organization';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

function state(count = 70) {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const club = s.teams[0]!.id, template = Object.values(s.players)[0]!;
  s.players = {}; s.rosters[club] = { active: [], futures: [], third: [] };
  for (const team of s.teams.slice(1)) s.rosters[team.id] = { active: [], futures: [], third: [] };
  for (let i = 0; i < count; i++) {
    const p = structuredClone(template); p.id = `held-${i}`; p.teamId = club; p.status = 'active';
    p.contract = { teamId: club, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 440 }] };
    s.players[p.id] = p; s.rosters[club]!.futures.push(p.id);
  }
  const d = openDraft(s, 2026, profileDraftSlots(s, 2026, [club]));
  const p = s.players[d.pool[0]!]!;
  p.origin.entryCategory = 'corporate';
  makePick(s, d, p);
  return { s, club, p, right: s.profileDraftRights![p.id]! };
}

it('records a full-roster nomination without creating a contract, activity or an extra registered player', () => {
  const { s, club, p, right } = state();
  expect(registeredIds(s, club)).toHaveLength(70);
  expect(p).toMatchObject({ teamId: null, contract: null, status: 'amateur' });
  expect(right).toMatchObject({ selectedOn: '2026-10-22', expiresOn: '2027-01-31', state: 'held' });
  expect(signDraftRight(s, right, '2026-12-02')).toBe(false);
  expect(right.state).toBe('held');
  expect(registeredIds(s, club)).toHaveLength(70);
});

it('reserves rookie places using only expiring contracts and rejects guaranteed removals atomically', () => {
  const { s, club, p, right } = state();
  s.players['held-0']!.contract!.salaries.push({ season: 2027, amount: 440 });
  expect(retentionCandidates(s, club, 2026)).not.toContain('held-0');
  const cuts = recommendedRetentionCuts(s, club, 2026);
  expect(cuts).toHaveLength(1);
  const before = JSON.stringify(s);
  expect(() => applyProfileRetention(s, club, 2026, '2026-12-02', [cuts[0]!, 'held-0'])).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  applyProfileRetention(s, club, 2026, '2026-12-02', cuts);
  expect(signDraftRight(s, right, '2026-12-02')).toBe(true);
  expect(p.contract).toMatchObject({ kind: 'rookie', salaries: [{ season: 2027, amount: 420 }] });
  expect(registeredIds(s, club)).toHaveLength(70);
  expect(signDraftRight(s, right, '2026-12-02')).toBe(false);
  expect(s.profileRetentions).toHaveLength(1);
  expect(s.players[cuts[0]!]!.moves!.at(-1)).toMatchObject({ kind: 'release', date: '2026-12-02' });
  applyProfileRetention(s, club, 2026, '2026-12-02', cuts);
  expect(s.profileRetentions).toHaveLength(1);
});

it('keeps unsigned domestic declared FA in the reserve count and outside non-renewal candidates', () => {
  const { s, club } = state();
  const p = s.players['held-0']!;
  p.service.profileFaDeclaration = { year: 2026, declaredOn: '2026-11-08', from: club, overseasEligible: false, retainedBy: club };
  expect(registeredIds(s, club)).toHaveLength(70);
  expect(retentionCandidates(s, club, 2026)).not.toContain(p.id);
});

it('preserves affordable depth when an over-budget CPU club can let a few costly expiring players go', () => {
  const { s, club } = state();
  s.teams.find(team => team.id === club)!.parent.type = 'citizen';
  for (const id of ['held-0', 'held-1', 'held-2']) s.players[id]!.contract!.salaries[0]!.amount = 250_000;
  s.players['held-3']!.contract!.salaries.push({ season: 2027, amount: 10_000 });
  const cuts = recommendedRetentionCuts(s, club, 2026);
  expect(cuts.length).toBeGreaterThan(0);
  expect(cuts.length).toBeLessThanOrEqual(3);
  expect(cuts.every(id => ['held-0', 'held-1', 'held-2'].includes(id))).toBe(true);
  expect(cuts).not.toContain('held-3');
});

it('retains unpaid rights through the inclusive deadline and expires them after save/reload without activity', () => {
  const { s, p, right } = state();
  expireDraftRights(s, '2027-01-31');
  expect(right.state).toBe('held');
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
  expireDraftRights(restored, '2027-02-01');
  expect(restored.profileDraftRights![p.id]!.state).toBe('expired');
  expect(restored.players[p.id]).toMatchObject({ status: 'amateur', teamId: null, contract: null });
});

it('charges an agreed user bonus exactly once, and never registers a contract above available funds', () => {
  const { s, club, right } = state(0);
  s.user = { teamId: club, fund: 99, payrollBudget: 100_000, ledger: [] } as unknown as LeagueState['user'];
  right.agreedBonus = 100;
  expect(draftRightSigningProblem(s, right, '2026-12-02')).toBe('fund');
  expect(signDraftRight(s, right, '2026-12-02')).toBe(false);
  s.user!.fund = 100;
  expect(signDraftRight(s, right, '2026-12-02')).toBe(true);
  expect(s.user!.fund).toBe(0);
  expect(s.user!.ledger).toHaveLength(1);
  expect(signDraftRight(s, right, '2026-12-02')).toBe(false);
  expect(s.user!.ledger).toHaveLength(1);
});

it('retries agreed rights after a later opening without replaying a signed contract on reload', () => {
  const { s, club, p, right } = state();
  processAgreedDraftRights(s, '2026-12-02');
  expect(right.state).toBe('held');
  applyProfileRetention(s, club, 2026, '2026-12-03', recommendedRetentionCuts(s, club, 2026));
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
  processAgreedDraftRights(restored, '2026-12-03');
  expect(restored.profileDraftRights![p.id]).toMatchObject({ state: 'signed', signedOn: '2026-12-03' });
  expect(registeredIds(restored, club)).toHaveLength(70);
  const signed = JSON.stringify(restored);
  processAgreedDraftRights(restored, '2026-12-04');
  expect(JSON.stringify(restored)).toBe(signed);
});
