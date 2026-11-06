import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { openMarket, faDate, profileFaSigningProblem, signTalk, playRound, checkRound, maxGuaranteed, type FaOffer } from '../src/league/fa';
import { foreignRoomAt, isForeignFreeAgent } from '../src/league/foreignfa';
import { freeAgencyDates } from '../src/league/profile-calendar';
import { profileDomesticFaReserved, profileFaAwaitingContract } from '../src/league/profile-free-agency';
import { pendingRookiePayroll, profilePayrollBudget, profilePlannedPayroll } from '../src/league/profile-organization';
import { postProfileWaiver } from '../src/league/profile-waivers';
import { registeredIds, type LeagueState } from '../src/league/state';
import type { ProfileDraftRight } from '../src/league/profile-draft-rights';
import { FA } from '../src/league/tuning';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const offer: FaOffer = { years: 1, annual: 1_000, bonus: 0, options: 0 };
function fixture(service = 8) {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.phase = 'offseason'; s.pending = null;
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  const dates = freeAgencyDates('2026-11-01');
  s.profileCalendar = { year: 2026, date: dates.publishedOn, completed: [], freeAgency: dates };
  s.user!.fund = 1_000_000; s.user!.payrollBudget = 1_000_000;
  const p = Object.values(s.players)[0]!;
  p.proSince = 2010; p.origin.entryCategory = 'highSchool'; p.scouting.current = 60;
  p.service.creditedSeasons = service; p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 1_000 }] };
  p.career = [{ year: 2026, teamId: p.teamId!, age: 25, days: 145, bat: null, pit: null, war: 2 }];
  return { s, p };
}
function market(s: LeagueState) { const m = openMarket(s, 2027); s.offseason!.fa = m; return m; }
function fill(s: LeagueState, teamId: string, size: number) {
  const sample = Object.values(s.players).find((p) => p.service.creditedSeasons === 0)!;
  while (registeredIds(s, teamId).length < size) {
    const p = structuredClone(sample); p.id = `${teamId}-fill-${registeredIds(s, teamId).length}`; p.teamId = teamId; p.service = { ...p.service, creditedSeasons: 0 };
    p.contract = { teamId, kind: 'standard', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: 420 }] };
    s.players[p.id] = p; s.rosters[teamId]!.futures.push(p.id);
  }
}
function right(s: LeagueState, teamId: string, id: string, kind: ProfileDraftRight['kind']) {
  (s.profileDraftRights ??= {})[id] = { id, teamId, draftYear: 2026, selectedOn: '2026-10-22', overall: 1, round: 1, kind, pathway: 'ordinary', expiresOn: '2027-03-31', state: 'held', bonus: 1_000 };
}

it('keeps domestic declarations within70, freezes eligibility and uses the explicit negotiation calendar', () => {
  const { s, p } = fixture(); const from = p.teamId!; fill(s, from, 70);
  const m = market(s), t = m.talks[p.id]!;
  expect(t).toBeTruthy(); expect(registeredIds(s, from)).toHaveLength(70);
  expect(profileDomesticFaReserved(p, from)).toBe(true); expect(profileFaAwaitingContract(p, 2027)).toBe(true);
  expect(t.profileDeclaration).toMatchObject({ from, retainedBy: from, overseasEligible: false });
  p.service.creditedSeasons = 9;
  expect(t.profileDeclaration!.overseasEligible).toBe(false);
  expect(faDate(m, 0)).toBe(s.profileCalendar!.freeAgency!.negotiationsOpenOn);
  expect(faDate(m, 7)).toBe('2026-11-20');
  expect(faDate({ year: 2026 }, 7)).toBe('2026-11-16');
  expect(profileFaSigningProblem(s, m, t, from, offer, 2027)).toBeNull();
  signTalk(s, m, t, from, offer, 0, 2027);
  expect(registeredIds(s, from)).toHaveLength(70); expect(p.service.profileFaDeclaration).toBeUndefined();
  expect(t.profileDeclaration!.retainedBy).toBe(from);
});

it('releases overseas-declaration ownership while retaining its original club and salary for compensation', () => {
  const { s, p } = fixture(9); const from = p.teamId!; fill(s, from, 70);
  const m = market(s), t = m.talks[p.id]!;
  expect(registeredIds(s, from)).toHaveLength(69); expect(p.teamId).toBeNull();
  expect(p.contract!.salaries[0]!.amount).toBe(1_000);
  expect(t.from).toBe(from); expect(t.profileDeclaration).toMatchObject({ retainedBy: null, overseasEligible: true });
  expect(profileDomesticFaReserved(p)).toBe(false);
  fill(s, from, 70);
  expect(profileFaSigningProblem(s, m, t, from, offer, 2027)).not.toBeNull();
});

it('does not turn an unsigned domestic declaration into a free roster slot when the market closes', () => {
  const { s, p } = fixture(); const from = p.teamId!;
  s.user!.teamId = from;
  const m = market(s), t = m.talks[p.id]!;
  m.order = [p.id]; t.offers = {}; t.interest = {}; m.round = FA.rounds.length - 1;
  playRound(s, m, 2027);
  expect(m.closed).toBe(true); expect(t.signed).toBeUndefined();
  expect(registeredIds(s, from)).toContain(p.id); expect(p.teamId).toBe(from);
  expect(profileDomesticFaReserved(p)).toBe(true); expect(s.pool ?? []).not.toContain(p.id);
});

it('reserves CPU rookie places and all held rookie minimum salaries, but reuses an already owned FA slot', () => {
  const { s, p } = fixture(); const m = market(s), t = m.talks[p.id]!;
  const cpu = s.teams.find((team) => team.id !== t.from && team.kind === 'existing')!.id;
  fill(s, cpu, 69); right(s, cpu, 'registered-right', 'registered'); right(s, cpu, 'development-right', 'development');
  expect(pendingRookiePayroll(s, cpu, 2026)).toBe(660);
  expect(profileFaSigningProblem(s, m, t, cpu, offer, 2027)).not.toBeNull();
  fill(s, t.from, 70); right(s, t.from, 'own-right', 'registered');
  expect(profileFaSigningProblem(s, m, t, t.from, offer, 2027)).toBeNull();
  const before = JSON.stringify(s);
  expect(() => signTalk(s, m, t, cpu, offer, 0, 2027)).toThrow(); expect(JSON.stringify(s)).toBe(before);
});

it('checks CPU guaranteed payroll plus rookie reserve at admission and rechecks stale bids immediately before signing', () => {
  const { s, p } = fixture(); const m = market(s), t = m.talks[p.id]!;
  const cpu = s.teams.find((team) => team.id !== t.from && team.kind === 'existing')!.id;
  right(s, cpu, 'r', 'registered'); right(s, cpu, 'd', 'development');
  const member = s.players[s.rosters[cpu]!.active[0]!]!;
  member.contract!.salaries[0]!.amount += profilePayrollBudget(s, cpu) - profilePlannedPayroll(s, cpu, 2027) - pendingRookiePayroll(s, cpu, 2026) - offer.annual;
  expect(profileFaSigningProblem(s, m, t, cpu, offer, 2027)).toBeNull();
  expect(profileFaSigningProblem(s, m, t, cpu, { ...offer, annual: 1_001 }, 2027)).not.toBeNull();
  member.contract!.salaries[0]!.amount++;
  const before = JSON.stringify(s);
  expect(() => signTalk(s, m, t, cpu, offer, 0, 2027)).toThrow(); expect(JSON.stringify(s)).toBe(before);
  t.offers[cpu] = { ...offer, day: 0 }; t.interest = { [cpu]: { enter: 0, open: 1, most: 1 } };
  m.order = [p.id]; m.round = 0;
  playRound(s, m, 2027); expect(t.offers[cpu]).toBeUndefined(); expect(t.signed?.teamId).not.toBe(cpu);
});

it('lets the user use an actual free slot without CPU rookie reservations and requires bonus plus maximum compensation cash', () => {
  const { s, p } = fixture(); const m = market(s), t = m.talks[p.id]!, user = s.user!.teamId;
  s.teams.find((team) => team.id === user)!.founded = 2025;
  fill(s, user, 69); right(s, user, 'user-right', 'registered'); right(s, user, 'user-right2', 'registered');
  t.grade = 'A'; delete t.free;
  const prepaid = { ...offer, bonus: 200, prepaid: true };
  s.user!.fund = 999;
  expect(checkRound(s, m, { kind: 'faRound', offers: { [p.id]: prepaid }, run: 'round' }, 2027)).not.toBeNull();
  s.user!.fund = 1_000;
  expect(checkRound(s, m, { kind: 'faRound', offers: { [p.id]: prepaid }, run: 'round' }, 2027)).toBeNull();
  signTalk(s, m, t, user, prepaid, 0, 2027);
  expect(registeredIds(s, user)).toHaveLength(70); expect(s.user!.fund).toBe(800);
  expect(p.service.profileFaDeclaration).toBeUndefined(); expect(s.offseason!.faQueue).toHaveLength(1);
});

it('blocks pending and unclaimed-season waiver players in foreign FA entry and final signing without mutation', () => {
  const { s, p } = fixture(); p.origin.kind = 'foreign'; p.contract!.kind = 'foreign';
  const from = p.teamId!; fill(s, from, 70);
  postProfileWaiver(s, p.id, '2026-04-01');
  expect(isForeignFreeAgent(s, p, 2027)).toBe(false); expect(foreignRoomAt(s, from, 2027, p.id)).toBe(0);
  expect(market(s).order).not.toContain(p.id);
  s.waivers = [];
  const m = market(s), t = m.talks[p.id]!;
  s.profileWaiverHistory = [{ id: p.id, from, posted: '2027-04-01', resolved: '2027-04-08', contractSeason: 2027, outcome: 'unclaimed', feeBase: 0, feeTax: 0, feeGross: 0 }];
  const before = JSON.stringify(s);
  expect(profileFaSigningProblem(s, m, t, from, offer, 2027)).not.toBeNull();
  expect(() => signTalk(s, m, t, from, offer, 0, 2027)).toThrow(); expect(JSON.stringify(s)).toBe(before);
  expect(profileFaSigningProblem(s, m, t, from, offer, 2028)).toBeNull();
});

it('rounds the user guarantee ceiling in the native yen negotiation increment', () => {
  const { s, p } = fixture(); const m = market(s), t = m.talks[p.id]!;
  s.user!.payrollBudget = 15_199;
  expect(maxGuaranteed(s, m, t, offer, 2027, {})).toBe(15_100);
});


it('preserves the fixed distribution places for users and blocks CPU external contracts until distribution finishes', () => {
  const { s, p } = fixture(); const m = market(s), t = m.talks[p.id]!;
  fill(s, s.user!.teamId, 58);
  expect(profileFaSigningProblem(s, m, t, s.user!.teamId, offer, 2027)).not.toBeNull();
  expect(profileFaSigningProblem(s, m, t, s.twelve!.teamId, offer, 2027)).not.toBeNull();
  s.teams.find((team) => team.id === s.twelve!.teamId)!.founded = 2025;
  expect(profileFaSigningProblem(s, m, t, s.twelve!.teamId, offer, 2027)).toBeNull();
});
