import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../src/i18n';
import { setEra } from '../src/league/era';
import type { LeagueState, UserClub } from '../src/league/state';
import { developmentIds, registeredIds } from '../src/league/state';
import { canMakeDevelopment, makeDevelopment, releasePlayer } from '../src/league/trade';
import { developmentContractText, noteProfileFreeContract, profileDevelopmentAsk, profileDevelopmentSigningProblem, signProfileDevelopment } from '../src/league/profile-development';
import { removeFromRoster } from '../src/league/offseason';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import messages from '../src/i18n/profiles/development-contracts.json';

const home = 'npb-c01', other = 'npb-p01';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); setLocale('ko'); });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'offseason'; s.year = 2026;
  s.profileCalendar = { year: 2026, date: '2026-12-01', completed: [] };
  s.user = { teamId: home, firstTeamYear: 2026, entry: 'manual', fund: 10_000, payrollBudget: 100_000, ledger: [], log: [],
    settings: { name: 'Test', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'Test', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
  const p = s.players[s.rosters[home]!.futures[0]!]!;
  p.contract = { teamId: home, kind: 'standard', signedIn: 2025, signingBonus: 900, salaries: [{ season: 2026, amount: 1_000 }, { season: 2027, amount: 1_200 }] };
  return s;
}
const candidate = (s: LeagueState) => s.rosters[home]!.futures[0]!;

it('rejects direct conversion unchanged, then records release and a separate asking-pay agreement without deleting guarantees', () => {
  const s = fixture(), id = candidate(s), before = JSON.stringify(s), prior = structuredClone(s.players[id]!.contract);
  expect(canMakeDevelopment(s, id)).toContain('자유계약');
  expect(() => makeDevelopment(s, id)).toThrow(); expect(JSON.stringify(s)).toBe(before);
  const owned = registeredIds(s, home).length;
  releasePlayer(s, id);
  expect(s.players[id]!.teamId).toBeNull(); expect(registeredIds(s, home)).toHaveLength(owned - 1);
  expect(s.profileFreeContracts?.[0]).toMatchObject({ id, from: home, date: '2026-12-01', previousRegistered: true, contract: prior });
  expect(s.user!.deadMoney).toEqual([expect.objectContaining({ season: 2027, amount: 1200 })]);
  expect(canMakeDevelopment(s, id)).toContain('2026-12-02');
  s.profileCalendar!.date = '2026-12-02';
  const asking = profileDevelopmentAsk(s, id), owed = structuredClone(s.user!.deadMoney);
  expect(asking).toBeGreaterThan(240); expect(canMakeDevelopment(s, id)).toBeNull();
  makeDevelopment(s, id);
  expect(s.players[id]!.contract).toMatchObject({ kind: 'development', salaries: [{ season: 2027, amount: asking }] });
  expect(s.user!.deadMoney).toEqual(owed); expect(registeredIds(s, home)).toHaveLength(owned - 1);
  expect(developmentIds(s, home)).toContain(id);
  expect(s.profileDevelopmentContracts?.[0]).toMatchObject({ id, annual: asking, previousRegistered: true, response: 'accept', responseModel: 'pool-ask' });
});

it('allows an older foreign free agent without importing the Korean age or30-player ownership cap', () => {
  const s = fixture(), id = candidate(s), p = s.players[id]!;
  p.birthday = '1988-04-01'; p.origin.nationality = '미국';
  // Keep the example independent of the foreign market's post-release retirement/market path.
  noteProfileFreeContract(s, p, home, '2026-12-01', 'nonrenewal'); removeFromRoster(s, p);
  p.teamId = null; p.contract = null; p.status = 'freeAgent'; (s.pool ??= []).push(id);
  const template = structuredClone(s.players[s.rosters[home]!.active[0]!]!);
  for (let i = 0; i < 31; i++) {
    const extra = structuredClone(template); extra.id = `dev-extra-${i}`;
    extra.contract = { teamId: home, kind: 'development', signedIn: 2026, signingBonus: 0, salaries: [{ season: 2027, amount: 240 }] };
    s.players[extra.id] = extra; s.rosters[home]!.third.push(extra.id);
  }
  s.profileCalendar!.date = '2026-12-02';
  expect(canMakeDevelopment(s, id)).toBeNull(); makeDevelopment(s, id);
  expect(p.contract!.kind).toBe('development'); expect(developmentIds(s, home).length).toBeGreaterThan(30);
});

it('blocks an in-season releasing club from a same-season development signing while leaving other-club eligibility separate', () => {
  const s = fixture(), id = candidate(s), p = s.players[id]!;
  noteProfileFreeContract(s, p, home, '2026-06-01', 'release'); removeFromRoster(s, p);
  p.teamId = null; p.contract = null; p.status = 'freeAgent'; (s.pool ??= []).push(id);
  expect(profileDevelopmentSigningProblem(s, id, home, 2026, '2026-06-02')).toContain('2026');
  expect(profileDevelopmentSigningProblem(s, id, other, 2026, '2026-06-02')).toBeNull();
  expect(profileDevelopmentSigningProblem(s, id, home, 2027, '2026-12-02')).toBeNull();
  s.profileWaiverHistory = [{ id, from: home, posted: '2026-05-25', resolved: '2026-06-01', contractSeason: 2026, outcome: 'unclaimed', feeBase: 0, feeTax: 0, feeGross: 0 }];
  expect(profileDevelopmentSigningProblem(s, id, other, 2026, '2026-06-02')).toContain('2026');
});

it('preserves a failed budget check atomically and persists the free-contract and agreement history', () => {
  const s = fixture(), id = candidate(s); releasePlayer(s, id); s.profileCalendar!.date = '2026-12-02'; s.user!.payrollBudget = 0;
  const before = JSON.stringify(s);
  expect(() => signProfileDevelopment(s, id, home, 2027, '2026-12-02')).toThrow(); expect(JSON.stringify(s)).toBe(before);
  const restored = JSON.parse(before) as LeagueState; restored.user!.payrollBudget = 100_000;
  makeDevelopment(restored, id);
  expect(restored.profileFreeContracts).toEqual(s.profileFreeContracts); expect(restored.profileDevelopmentContracts).toHaveLength(1);
});

it('provides three-language messages while keeping persisted agreement text canonical', () => {
  for (const row of Object.values(messages)) for (const locale of ['ko', 'en', 'ja'] as const) expect(row[locale].trim()).not.toBe('');
  setLocale('ko'); const saved = developmentContractText('signed', { name: 'Test', season: 2027 }, true);
  setLocale('en'); expect(developmentContractText('signed', { name: 'Test', season: 2027 }, true)).toBe(saved);
  expect(developmentContractText('freeContractFirst')).toContain('publicly released');
});
