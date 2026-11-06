import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UserClub, LeagueState } from '../src/league/state';
import { registeredIds } from '../src/league/state';
import { setEra } from '../src/league/era';
import { setLocale } from '../src/i18n';
import { chooseActive, foreignSlots, matchInputs } from '../src/league/manager';
import { canMove, canRegister, manualReplacements, movePlayer, registerPlayer } from '../src/league/entry';
import { applyEntry, checkEntry, chooseEntry, entryProblem, entryRules, noteEligibility } from '../src/league/postentry';
import { countsAsRegistrationForeign, foreignOwnershipRoom, noteProfileDemotions, profileDevelopmentProblem, profileRosterProblem, registrationAvailable, revokeProfilePostEligibility } from '../src/league/profile-registration';
import { isForeign, isPitcher } from '../src/league/players';
import { foreignMarket, openForeign } from '../src/league/trade';
import { slotOpen } from '../src/league/devforeign';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import messages from '../src/i18n/profiles/registration.json';
import { settleProfileRegistrationDays } from '../src/league/season';

const home = 'npb-c01', away = 'npb-p01';
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); setLocale('ko'); });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });

/** Native, small deterministic roster fixture: no history generation and no cloned KBO save. */
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const template = structuredClone(Object.values(s.players)[0]!);
  s.year = 2026; s.phase = 'regular';
  s.schedule = [{ id: 'registration-game', date: '2026-04-01', home, away }];
  for (const teamId of [home, away]) {
    s.rosters[teamId] = { active: [], futures: [], third: [] };
    for (let index = 0; index < 70; index++) {
      const p = structuredClone(template), pitcher = index < 20, foreign = index < 4 || (index >= 20 && index < 24);
      p.id = `${teamId}-r${index}`; p.name = `Player ${p.id}`; p.teamId = teamId;
      p.status = 'active'; p.proSince = 2020; p.birthday = '2000-01-01';
      p.role = pitcher ? index < 8 ? 'SP' : 'RP' : index % 8 === 0 ? 'C' : index % 8 < 5 ? 'IF' : 'OF';
      p.position = pitcher ? null : (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const)[index % 8]!;
      p.twoWay = false;
      p.origin = { ...p.origin, kind: foreign ? 'foreign' : 'draftClass', nationality: foreign ? '미국' : '일본', asiaQuota: false };
      p.contract = { teamId, kind: index >= 60 ? 'development' : foreign ? 'foreign' : 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: index >= 60 ? 240 : 420 }] };
      const tools = { contact: 60, power: 60, eye: 60, speed: 60, defense: 60, stuff: 60, command: 60, breaking: 60, stamina: 60 };
      p.hidden.current = { ...tools }; p.hidden.potential = { ...tools };
      p.scouting.tools = { ...tools }; p.scouting.futureTools = { ...tools }; p.scouting.current = 60; p.scouting.futureValue = 60;
      s.players[p.id] = p; s.rosters[teamId]!.futures.push(p.id);
    }
  }
  return s;
}
const foreignOf = (s: LeagueState, ids: readonly string[]) => ids.map((id) => s.players[id]!).filter(isForeign);
const user = (s: LeagueState) => {
  s.user = { teamId: home, firstTeamYear: 2026, entry: 'manual', fund: 1_000_000, payrollBudget: 1_000_000, ledger: [], log: [],
    settings: { name: 'Test', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'Test', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
};
const select = (s: LeagueState, teamId: string, ids: string[]) => {
  const all = [...s.rosters[teamId]!.active, ...s.rosters[teamId]!.futures, ...s.rosters[teamId]!.third];
  s.rosters[teamId] = { active: [...ids], futures: all.filter((id) => !ids.includes(id)), third: [] };
};

it('keeps finite recruiting independent of ownership, registered composition and expiring benefits', () => {
  const s = fixture();
  expect(foreignSlots(s, home).regular).toBe(5);
  expect(foreignOwnershipRoom(s, home)).toBe(10);
  expect(openForeign(s, home).regular).toBe(10);
  expect(slotOpen(s, home, 2026)).toBe(true);
  const ordinary = chooseActive(s, home);
  expect(ordinary).toHaveLength(31); expect(foreignOf(s, ordinary)).toHaveLength(5);
  expect(foreignOf(s, ordinary).filter(isPitcher).length).toBeLessThanOrEqual(4);
  s.teams.find((team) => team.id === home)!.benefitsUntil = 2027;
  expect(foreignSlots(s, home).regular).toBe(5);
  expect(foreignOf(s, chooseActive(s, home))).toHaveLength(6);
  s.year = 2028;
  expect(foreignOf(s, chooseActive(s, home))).toHaveLength(5);
});

it('enforces ten-day eligibility for manual and CPU choices and foreign limits on manual additions', () => {
  const s = fixture(); user(s);
  select(s, home, chooseActive(s, home));
  const removed = s.rosters[home]!.active.find((id) => !isForeign(s.players[id]!))!;
  movePlayer(s, removed, 'futures');
  expect(s.demoted?.[removed]).toBe('2026-04-01');
  expect(registrationAvailable(s, removed, '2026-04-10')).toBe(false);
  expect(registrationAvailable(s, removed, '2026-04-11')).toBe(true);
  expect(chooseActive(s, home, { date: '2026-04-10' })).not.toContain(removed);
  const next = s.rosters[home]!.active.filter((id) => id !== s.rosters[home]!.active.at(-1));
  noteProfileDemotions(s, home, next, '2026-04-02');
  expect(s.demoted?.[s.rosters[home]!.active.at(-1)!]).toBe('2026-04-02');
  select(s, home, next);
  const additional = s.rosters[home]!.futures.find((id) => isForeign(s.players[id]!) && !s.rosters[home]!.active.includes(id))!;
  expect(canMove(s, additional, 'active')).toContain('외국인');
  setLocale('en'); expect(canMove(s, additional, 'active')).toContain('foreign');
});

it('keeps emergency replacements inside the legal registration pool', () => {
  const s = fixture(); user(s);
  const selected = chooseActive(s, home), foreigners = selected.filter((id) => isForeign(s.players[id]!));
  const domestic = selected.filter((id) => !isForeign(s.players[id]!)).slice(0, 21);
  select(s, home, [...foreigners, ...domestic]);
  const hurt = domestic[0]!;
  s.injuries[hurt] = { until: '2026-05-01', days: 30, onList: true, part: 'test' };
  const banned = s.rosters[home]!.futures.find((id) => !isForeign(s.players[id]!) && s.players[id]!.contract?.kind !== 'development')!;
  s.demoted = { [banned]: '2026-03-29' };
  manualReplacements(s, (candidates) => candidates[0]);
  expect(s.rosters[home]!.active).toHaveLength(26);
  expect(s.rosters[home]!.active).not.toContain(hurt); expect(s.rosters[home]!.active).not.toContain(banned);
  expect(s.demoted[hurt]).toBe('2026-04-01');
  expect(profileRosterProblem(s, home, s.rosters[home]!.active, 'registered')).toBeNull();
});

it('settles the former roster through yesterday before a manual call-up earns service or salary days', () => {
  const s = fixture(); user(s);
  select(s, home, chooseActive(s, home));
  s.schedule.push({ id: 'next-registration-game', date: '2026-04-03', home, away });
  s.next = 1; s.countedThrough = '2026-04-01';
  const outgoing = s.rosters[home]!.active.find((id) => !isForeign(s.players[id]!))!;
  const incoming = s.rosters[home]!.futures.find((id) => !isForeign(s.players[id]!) && s.players[id]!.contract?.kind !== 'development')!;
  movePlayer(s, outgoing, 'futures'); movePlayer(s, incoming, 'active');
  expect(s.lines[outgoing]?.registeredDays).toBe(1);
  expect(s.lines[incoming]?.registeredDays ?? 0).toBe(0);
  settleProfileRegistrationDays(s, '2026-04-04');
  expect(s.lines[outgoing]?.registeredDays).toBe(1);
  expect(s.lines[incoming]?.registeredDays).toBe(1);
});

it('uses the February-July development window, counts imports against seventy and raises promotion pay', () => {
  const s = fixture(); user(s);
  const p = s.players[`${home}-r60`]!;
  p.origin.kind = 'foreign'; p.origin.devForeign = true;
  expect(profileDevelopmentProblem(s, home, '2026-01-31')?.kind).toBe('developmentWindow');
  expect(profileDevelopmentProblem(s, home, '2026-02-01')).toBeNull();
  expect(profileDevelopmentProblem(s, home, '2026-07-31')).toBeNull();
  expect(profileDevelopmentProblem(s, home, '2026-08-01')?.kind).toBe('developmentWindow');
  expect(canRegister(s, p.id)).toBeNull(); registerPlayer(s, p.id);
  expect(p.contract).toMatchObject({ kind: 'foreign', salaries: [{ season: 2026, amount: 420 }] });
  for (let i = 61; i < 69; i++) s.players[`${home}-r${i}`]!.contract!.kind = 'standard';
  const extra = structuredClone(p); extra.id = `${home}-extra`; s.players[extra.id] = extra; s.rosters[home]!.futures.push(extra.id);
  expect(registeredIds(s, home)).toHaveLength(70);
  expect(canRegister(s, `${home}-r69`)).toContain('70');
  expect(foreignOwnershipRoom(s, home)).toBe(0); expect(slotOpen(s, home, 2026)).toBe(false);
});

it('separates CS registration from championship candidates and preserves cutoff membership', () => {
  const s = fixture();
  s.schedule[0]!.date = '2026-08-31'; s.next = 1; noteEligibility(s);
  s.phase = 'postseason';
  expect(entryRules('semipo').registered).toBe(31); expect(entryRules('ks').registered).toBe(40);
  const cs = chooseEntry(s, home, '2026-10-01', 'semipo');
  expect(cs).toHaveLength(31); expect(foreignOf(s, cs)).toHaveLength(5);
  expect(checkEntry(s, home, cs, '2026-10-01', 'semipo')).toBeNull();
  const final = chooseEntry(s, home, '2026-10-15', 'ks');
  expect(final).toHaveLength(40); expect(foreignOf(s, final).length).toBeGreaterThan(5);
  expect(checkEntry(s, home, final, '2026-10-15', 'ks')).toBeNull();
  expect(checkEntry(s, home, final, '2026-10-15', 'semipo')).not.toBeNull();
  const removed = final[0]!;
  revokeProfilePostEligibility(s, removed, home);
  expect(entryProblem(s, home, removed, '2026-10-15', 'ks')).toBe('late');
  const freshFinal = chooseEntry(s, home, '2026-10-15', 'ks');
  applyEntry(s, home, freshFinal, 'ks', '2026-10-15');
  expect(s.rosters[home]!.active).toEqual(freshFinal);
});

it('limits real engine inputs to twenty-six with foreign 4 and each role 3, including a no-DH game', () => {
  const s = fixture(); s.phase = 'postseason';
  for (const id of [home, away]) select(s, id, chooseEntry(s, id, '2026-10-15', 'ks'));
  const game = matchInputs(s, '2026-10-15', { teamId: home }, { teamId: away });
  expect(game.home?.lineup.some((p) => p.pos === 'P')).toBe(true);
  for (const team of [game.home, game.away]) {
    expect(team).not.toBeNull();
    const ids = [...new Set([team!.starter.id, ...team!.lineup.map((p) => p.id), ...(team!.bench ?? []).map((p) => p.id), ...team!.bullpen.map((p) => p.id)])];
    expect(ids.length).toBeLessThanOrEqual(26);
    const foreign = foreignOf(s, ids);
    expect(foreign.length).toBeLessThanOrEqual(4);
    expect(foreign.filter(isPitcher).length).toBeLessThanOrEqual(3);
    expect(foreign.filter((p) => !isPitcher(p)).length).toBeLessThanOrEqual(3);
  }
});

it('activates foreign quota exemption only in its saved effective season and generates no Asia-quota candidates', () => {
  const s = fixture(), p = s.players[`${home}-r0`]!;
  p.service.creditedSeasons = 8; p.service.foreignDomesticFrom = 2027;
  expect(countsAsRegistrationForeign(s, p, 2026)).toBe(true);
  expect(countsAsRegistrationForeign(s, p, 2027)).toBe(false);
  const market = foreignMarket(s, home);
  expect(market.length).toBeGreaterThan(0);
  expect(market.some((player) => player.origin.asiaQuota)).toBe(false);
  expect(market.some((player) => player.origin.nationality === '일본')).toBe(false);
});

it('provides matching Korean, English and Japanese registration messages', () => {
  for (const row of Object.values(messages)) for (const language of ['en', 'ja'] as const) {
    expect(row[language].trim()).not.toBe(''); expect(row[language]).not.toMatch(/[가-힣]/);
    expect(row[language].match(/\{\w+\}/g) ?? []).toEqual(row.ko.match(/\{\w+\}/g) ?? []);
  }
});
