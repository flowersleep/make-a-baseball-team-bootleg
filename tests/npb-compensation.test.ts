import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { aiCompensation, canReceiveCompensation, compensationCash, queuedDecision, type FaQueueItem } from '../src/league/market';
import { checkAnnual, resolveAnnual } from '../src/league/userclub';
import { registeredIds, type LeagueState } from '../src/league/state';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { vi.unstubAllEnvs(); setEra(null); });

function fixture(size: number) {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const from = s.teams[0]!.id, to = s.teams[1]!.id;
  s.profileCalendar = { year: 2026, date: '2026-12-24', completed: [] };
  s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  for (const p of Object.values(s.players)) {
    p.proSince = 2020;
    if (p.contract?.kind !== 'development') p.contract!.kind = 'standard';
    p.scouting.current = 80; p.scouting.futureValue = 80;
    p.scouting.tools = { ...p.scouting.tools, contact: 80, power: 80, eye: 80, speed: 80, defense: 80 };
    p.scouting.futureTools = { ...p.scouting.tools };
  }
  const sample = s.players[s.rosters[from]!.active[0]!]!;
  while (registeredIds(s, from).length < size) {
    const p = structuredClone(sample); p.id = `fill-${registeredIds(s, from).length}`;
    s.players[p.id] = p; s.rosters[from]!.futures.push(p.id);
  }
  const pick = s.players[s.rosters[to]!.active[0]!]!;
  const item: FaQueueItem = { kind: 'compensation', from, to, fa: sample.id, grade: 'A', salary: 1_000 };
  const protectedIds = new Set(registeredIds(s, to).filter((id) => id !== pick.id));
  return { s, from, to, pick, item, protectedIds };
}

it('uses the existing cash compensation when a CPU recipient already owns 70, without moving a player', () => {
  const { s, from, to, pick, item, protectedIds } = fixture(70);
  s.user = { teamId: to, fund: 10_000, ledger: [], log: [] } as unknown as LeagueState['user'];
  expect(canReceiveCompensation(s, from, 2027)).toBe(false);
  aiCompensation(s, item, protectedIds, 2027);
  expect(registeredIds(s, from)).toHaveLength(70); expect(pick.teamId).toBe(to);
  expect(s.user!.fund).toBe(10_000 - compensationCash('A', 1_000).cashOnly);
  expect(pick.moves?.some((row) => row.kind === 'compensation')).not.toBe(true);
});

it('accepts the 70th compensation player and records the actual winter date', () => {
  const { s, from, pick, item, protectedIds } = fixture(69);
  aiCompensation(s, item, protectedIds, 2027);
  expect(registeredIds(s, from)).toHaveLength(70); expect(pick.teamId).toBe(from);
  expect(pick.moves?.at(-1)).toMatchObject({ kind: 'compensation', date: '2026-12-24' });
});

it('rechecks a stale user compensation choice before consuming its queue item or modifying either roster', () => {
  const { s, from, to, pick, item } = fixture(70);
  s.user = { teamId: from, fund: 10_000, ledger: [], log: [] } as unknown as LeagueState['user'];
  s.offseason!.faQueue = [item];
  const decision = { kind: 'faCompensation' as const, fa: item.fa, grade: item.grade, to, list: [pick.id], withPlayer: 500, cashOnly: 800 };
  expect(queuedDecision(s, item, 2027)).toMatchObject({ kind: 'faCompensation', list: [] });
  expect(checkAnnual(s, decision, { kind: 'faCompensation', player: pick.id })).not.toBeNull();
  const before = JSON.stringify(s);
  expect(() => resolveAnnual(s, decision, { kind: 'faCompensation', player: pick.id })).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  expect(checkAnnual(s, decision, { kind: 'faCompensation', player: null })).toBeNull();
  resolveAnnual(s, decision, { kind: 'faCompensation', player: null });
  expect(registeredIds(s, from)).toHaveLength(70); expect(s.user!.fund).toBe(10_800);
});
