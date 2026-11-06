import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { rng, hashUnit } from '../src/draftroom';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import { NPB_POSTING_MARKET as policy } from '../src/rules/profiles/npb-posting-market';
import { createOverseasClubs } from '../src/league/overseas-clubs';
import { chargePostingPool, createPostingPeriod, postingPoolRemaining } from '../src/league/international-posting-pool';
import { ageOn, firstMinorTerm, postingEligibility } from '../src/league/posting-eligibility';
import { minorPostingSignatureDay, openProfilePosting, profilePostingState, registerProfileInternational, profileMinorOffers } from '../src/league/profile-posting';
import { post, processProfilePostings, registerProfilePostingCandidates, postingNote } from '../src/league/posting';
import { mlbWinter } from '../src/league/mlb';
import { getLocale, setLocale } from '../src/i18n';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); setLocale('ko'); });
function fixture(openedOn = '2026-11-01') {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const p = Object.values(s.players)[0]!;
  p.birthday = '2003-06-01'; p.proSince = 2021; p.scouting.current = 72;
  p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 1_000 }] };
  p.career = [{ year: 2026, teamId: p.teamId!, age: 23, days: 100, bat: null, pit: null, war: 1 }];
  s.profileCalendar = { year: 2026, date: openedOn, completed: [] };
  let index = 0; while (rng(`minor-${index}|posting|2027|${p.id}`)() > 0.1) index++;
  s.seed = `minor-${index}`;
  return { s, p };
}
function register(s: LeagueState, id: string, period = 2026) {
  registerProfileInternational(s, { playerId: id, period, registeredOn: `${period - 1}-11-01`, evidence: 'recorded-registration' });
}
function tick(s: LeagueState, date: string) { s.profileCalendar!.date = date; processProfilePostings(s, date); }

it('keeps 30 stable pool owners, legacy names and seeded additional names independent of locale', () => {
  const clubs = createOverseasClubs('catalog');
  expect(clubs).toHaveLength(30); expect(new Set(clubs.map((club) => club.id)).size).toBe(30);
  expect(clubs.filter((club) => club.legacyDisplayId)).toHaveLength(20);
  expect(clubs.filter((club) => club.poolClass === 'A')).toHaveLength(8);
  expect(clubs.filter((club) => club.poolClass === 'B')).toHaveLength(7);
  setLocale(getLocale() === 'en' ? 'ja' : 'en');
  expect(createOverseasClubs('catalog')).toEqual(clubs);
  expect(createOverseasClubs('other').filter((club) => club.legacyDisplayId)).toEqual(clubs.filter((club) => club.legacyDisplayId));
});

it('uses birthday and recorded professional seasons, never FA credits or a proSince subtraction', () => {
  const { p } = fixture();
  p.birthday = '2001-12-01'; p.service.creditedSeasons = 20; p.proSince = 2000;
  expect(postingEligibility(p, '2026-11-30', policy).route).toBe('minor');
  expect(postingEligibility(p, '2026-12-01', policy).route).toBe('unknown');
  p.career = Array.from({ length: 6 }, (_, i) => ({ ...p.career[0]!, year: 2021 + i }));
  p.career.push({ ...p.career[0]!, level: 'futures' });
  expect(postingEligibility(p, '2026-12-01', policy)).toMatchObject({ route: 'major', professionalYears: [2021, 2022, 2023, 2024, 2025, 2026] });
  expect(ageOn(p, '2026-12-01')).toBe(25);
});

it('uses the June 5 preceding signing for initial 6/7-season minor terms', () => {
  const { p } = fixture(); p.birthday = '2007-06-06';
  expect(firstMinorTerm(p, '2027-01-20', policy)).toBe(7);
  p.birthday = '2007-06-05';
  expect(firstMinorTerm(p, '2027-01-20', policy)).toBe(6);
});

it('records next-period registration on the actual Nov 1 event without fabricating the current period', () => {
  const { s, p } = fixture();
  let id = 0; while (hashUnit(`registration-${id}-mlb-dream`) >= 0.5) id++;
  const previousId = p.id; delete s.players[previousId]; p.id = `registration-${id}`; s.players[p.id] = p;
  s.rosters[p.teamId!]!.active = [p.id];
  registerProfilePostingCandidates(s, '2026-11-01'); registerProfilePostingCandidates(s, '2026-11-01');
  expect(s.profilePosting!.registrations.filter((row) => row.playerId === p.id)).toEqual([{ playerId: p.id, period: 2027, registeredOn: '2026-11-01', evidence: 'simulated-administration' }]);
  expect(() => registerProfileInternational(s, { playerId: p.id, period: 2026, registeredOn: '2026-11-01', evidence: 'simulated-administration' })).toThrow(/Late/);
});

it('leaves an unregistered young player with the original club and produces no invented approval or fee', () => {
  const { s, p } = fixture(); const team = p.teamId;
  const res = post(s, p.id, 2027);
  expect(res.pending).toEqual({ openedOn: '2026-11-01', deadline: '2026-12-15' });
  expect(postingNote(s, res, p.name)).toContain('2026-12-15');
  tick(s, '2026-12-15');
  expect(p.teamId).toBe(team); expect(p.status).toBe('active'); expect(p.mlb).toBeUndefined();
  expect(s.profilePosting!.windows[0]).toMatchObject({ status: 'failed', block: 'registration', resolvedOn: '2026-12-15' });
  expect(Object.keys(s.profilePosting!.periods)).toHaveLength(0);
});

it('settles one minor bonus, pool debit and departure even after the opening day event, and survives replay', () => {
  const { s, p } = fixture(); register(s, p.id);
  tick(s, '2026-11-01'); post(s, p.id, 2027);
  const window = s.profilePosting!.windows[0]!, result = window.result!;
  expect(result.kind).toBe('minor'); if (result.kind !== 'minor') throw new Error('Expected minor signing');
  expect(result.receipt.bonusUSD).toBeGreaterThanOrEqual(2_550_000);
  expect(result.receipt.bonusUSD).toBeLessThanOrEqual(3_450_000);
  expect(result.receipt.releaseFeeUSD).toBe(result.receipt.bonusUSD / 4);
  expect(p.status).toBe('overseas'); expect(p.mlb).toMatchObject({ years: 0, total: 0, entryContract: { kind: 'minor', initialTermSeasons: 6, salaryStatus: 'not-simulated' } });
  expect(s.profilePosting!.periods[2026]!.receipts).toHaveLength(1);
  const snapshot = JSON.stringify(s.profilePosting); tick(s, '2026-11-01'); expect(JSON.stringify(s.profilePosting)).toBe(snapshot);
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState; tick(restored, '2026-12-16');
  expect(restored.profilePosting!.periods[2026]!.receipts).toHaveLength(1);
  expect(p.moves!.at(-1)!.date).toBe('2026-11-01');
});

it('waits through the closed period but never extends the posting deadline or reuses a previous-year pool', () => {
  const { s, p } = fixture('2026-12-05'); register(s, p.id, 2027);
  const res = post(s, p.id, 2027), window = s.profilePosting!.windows[0]!;
  expect(res.pending!.deadline).toBe('2027-01-18'); expect(minorPostingSignatureDay(s, window)).toBe('2027-01-15');
  tick(s, '2026-12-20'); expect(p.status).toBe('active');
  tick(s, '2027-01-14'); expect(p.status).toBe('active');
  tick(s, '2027-01-15'); expect(p.status).toBe('overseas');
  expect(Object.keys(s.profilePosting!.periods)).toEqual(['2027']);
  expect(window.resolvedOn).toBe('2027-01-15');
});

it('searches from the actual resumed date and does not sign retroactively after a skipped deadline', () => {
  const { s, p } = fixture('2026-11-15'); register(s, p.id);
  openProfilePosting(s, p.id, 2027);
  expect(minorPostingSignatureDay(s, s.profilePosting!.windows[0]!, '2026-12-10')).toBe('2026-12-10');
  expect(minorPostingSignatureDay(s, s.profilePosting!.windows[0]!, '2026-12-16')).toBeUndefined();
  tick(s, '2026-12-30');
  expect(p.status).toBe('active'); expect(s.profilePosting!.windows[0]!.status).toBe('failed');
});

it('rechecks each club balance, saves tie order, and cannot create an offer below the player minimum', () => {
  const { s, p } = fixture(); register(s, p.id); openProfilePosting(s, p.id, 2027);
  const state = profilePostingState(s), window = state.windows[0]!;
  state.periods[2026] = createPostingPeriod(2026, state.clubs, policy);
  const period = state.periods[2026];
  for (const row of Object.values(period.clubs)) row.chargedUSD = row.initialUSD - 2_550_000;
  const offers = profileMinorOffers(s, window, '2026-12-15');
  expect(offers).toHaveLength(30); expect(offers.every((offer) => offer.bonusUSD === 2_550_000)).toBe(true);
  expect(profileMinorOffers(JSON.parse(JSON.stringify(s)), window, '2026-12-15')).toEqual(offers);
  period.clubs[offers[0]!.clubId]!.chargedUSD++;
  expect(profileMinorOffers(s, window, '2026-12-15')).not.toContainEqual(offers[0]);
  for (const row of Object.values(period.clubs)) row.chargedUSD = row.initialUSD;
  tick(s, '2026-12-15'); expect(p.status).toBe('active'); expect(window.status).toBe('failed');
});

it('rejects invalid, over-cap and conflicting receipts while exempt small bonuses remain uncharged', () => {
  const clubs = createOverseasClubs('pool'), period = createPostingPeriod(2026, clubs, policy), clubId = clubs[0]!.id;
  const receipt = { id: 'a', playerId: 'p', clubId, signedOn: '2026-01-15', bonusUSD: 10_000, chargedUSD: 0, releaseFeeUSD: 2_500 };
  chargePostingPool(period, receipt, policy); chargePostingPool(period, receipt, policy); expect(period.receipts).toHaveLength(1);
  expect(postingPoolRemaining(period, clubId)).toBe(period.clubs[clubId]!.initialUSD);
  expect(() => chargePostingPool(period, { ...receipt, bonusUSD: 20_000 }, policy)).toThrow(/conflicts/);
  expect(() => chargePostingPool(period, { ...receipt, id: 'b', playerId: 'p2', signedOn: '2026-02-31' }, policy)).toThrow();
  expect(() => chargePostingPool(period, { ...receipt, id: 'b', playerId: 'p2', bonusUSD: 20_000_000, chargedUSD: 20_000_000, releaseFeeUSD: 5_000_000 }, policy)).toThrow();
});

it('preserves the young farm-only player and original annual overseas performance without guaranteed major pay', () => {
  const { s, p } = fixture(); p.career = [{ ...p.career[0]!, level: 'futures', days: 0 }]; register(s, p.id);
  post(s, p.id, 2027); tick(s, '2026-12-15'); expect(s.players[p.id]).toBe(p);
  mlbWinter(s, 2027); expect(p.mlb!.seasons).toHaveLength(1);
  expect(p.mlb!.seasons[0]).toMatchObject({ model: 'annual-summary', year: 2027 });
  expect(p.mlb!.seasons[0]!.clubId).toBe(p.mlb!.entryContract!.clubId);
  expect(p.mlb!.entryContract).toMatchObject({ kind: 'minor', salaryStatus: 'not-simulated', serviceStatus: 'not-simulated' });
  const before = JSON.stringify(p.mlb); mlbWinter(s, 2027); expect(JSON.stringify(p.mlb)).toBe(before);
});

it('keeps the exempt major route separate from international pool and closes it at day45', () => {
  const { s, p } = fixture(); p.birthday = '1999-01-01'; p.proSince = 2020;
  p.career = Array.from({ length: 6 }, (_, i) => ({ ...p.career[0]!, year: 2021 + i }));
  post(s, p.id, 2027); tick(s, '2026-12-14'); expect(p.status).toBe('active'); tick(s, '2026-12-15');
  expect(p.mlb!.entryContract!.kind).toBe('major'); expect(p.mlb!.total).toBeGreaterThan(0);
  expect(Object.keys(s.profilePosting!.periods)).toHaveLength(0);
});

it('distinguishes October approval from actual November filing without reversing the game date', () => {
  const { s, p } = fixture('2026-10-25'); register(s, p.id);
  const result = post(s, p.id, 2027), window = s.profilePosting!.windows[0]!;
  expect(result.pending).toMatchObject({ scheduled: true, openedOn: '2026-11-01', deadline: '2026-12-15' });
  expect(window).toMatchObject({ status: 'scheduled', requestedOn: '2026-10-25', scheduledOpeningOn: '2026-11-01' });
  expect(window.openedActualOn).toBeUndefined(); expect(p.service.postedIn).toBeUndefined();
  expect(s.profileCalendar!.date).toBe('2026-10-25');
  tick(s, '2026-10-31'); expect(window.status).toBe('scheduled');
  tick(s, '2026-11-01'); expect(window).toMatchObject({ status: 'signed', openedActualOn: '2026-11-01', resolvedOn: '2026-11-01' });
  expect(p.service.postedIn).toBe(2026);
  expect(s.profilePosting!.registrations.some((row) => row.playerId === p.id && row.period === 2027 && row.registeredOn === '2026-11-01')).toBe(true);
});

it('files an overdue scheduled approval on the real resumed date rather than inventing Nov 1 processing', () => {
  const { s, p } = fixture('2026-10-25'); post(s, p.id, 2027); tick(s, '2026-11-03');
  const window = s.profilePosting!.windows[0]!;
  expect(window).toMatchObject({ status: 'open', scheduledOpeningOn: '2026-11-01', openedOn: '2026-11-03', openedActualOn: '2026-11-03', deadline: '2026-12-17' });
  expect(s.profilePosting!.registrations).toHaveLength(0);
});

it('credits the Japanese club once in native yen storage and keeps the original USD receipt', () => {
  const { s, p } = fixture();
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  const from = p.teamId!, user = s.user!;
  s.rosters[from]!.active = s.rosters[from]!.active.filter((id) => id !== p.id);
  p.teamId = user.teamId; p.contract!.teamId = user.teamId; s.rosters[user.teamId]!.active.push(p.id);
  s.profileCalendar = { year: 2026, date: '2026-11-01', completed: [] }; s.phase = 'offseason';
  register(s, p.id); const fund = user.fund, ledgerSize = user.ledger.length;
  const result = post(s, p.id, 2027);
  expect(result.minorDeal).toBeTruthy();
  expect(user.fund - fund).toBe(Math.round(result.minorDeal!.feeUSD * 0.015));
  expect(user.ledger).toHaveLength(ledgerSize + 1);
  post(s, p.id, 2027); tick(s, '2026-11-02'); expect(user.ledger).toHaveLength(ledgerSize + 1);
});

it('cannot spend the same last club balance on two pending players on one day', () => {
  const { s, p } = fixture(); p.scouting.current = 65;
  const second = structuredClone(p); second.id = `${p.id}-second`; s.players[second.id] = second; s.rosters[p.teamId!]!.active.push(second.id);
  let seed = 0; while ([p, second].some((player) => rng(`two-${seed}|posting|2027|${player.id}`)() > 0.1)) seed++;
  s.seed = `two-${seed}`;
  register(s, p.id); register(s, second.id);
  openProfilePosting(s, p.id, 2027); openProfilePosting(s, second.id, 2027);
  const state = profilePostingState(s), period = state.periods[2026] = createPostingPeriod(2026, state.clubs, policy);
  for (const row of Object.values(period.clubs)) row.chargedUSD = row.initialUSD;
  const clubId = state.clubs[0]!.id; period.clubs[clubId]!.chargedUSD -= 1_000_000;
  tick(s, '2026-11-01');
  expect(period.receipts).toHaveLength(1); expect(postingPoolRemaining(period, clubId)).toBeLessThan(850_000);
  expect([p, second].filter((player) => player.status === 'overseas')).toHaveLength(1);
  expect(state.windows.filter((window) => window.status === 'open')).toHaveLength(1);
  tick(s, '2026-12-15'); expect(state.windows.filter((window) => window.status === 'failed')).toHaveLength(1);
});
