import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { setLocale } from '../src/i18n';
import { NPB_NATIONAL } from '../src/rules/profiles/npb-national';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { draftClass } from '../src/league/players';
import { careerStages } from '../src/league/amateur';
import { eventsIn, eventById, realFinish, internationalOdds, internationalCrowdEffect } from '../src/league/international';
import { finishEvent, selectNationalTeam, nationalDecision } from '../src/league/national';
import { playNationalGames, nationalTeamName } from '../src/league/nationalgames';
import { playAsiaSeries, asiaLeagueLabel } from '../src/league/asiaseries';
import type { LeagueState } from '../src/league/state';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import resources from '../src/i18n/profiles/npb-national.json';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { vi.unstubAllEnvs(); setEra(null); setLocale('ko'); });

function nationalState(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.seed = 'npb-national-model-0'; s.players = {};
  for (const id of Object.keys(s.rosters)) s.rosters[id] = { active: [], futures: [], third: [] };
  const club = s.teams[0]!.id;
  for (const p of draftClass(s.seed, 2026).slice(0, 100)) {
    p.teamId = club; p.status = 'active'; p.contract = { teamId: club, kind: 'standard', signedIn: 2025, signingBonus: 0, salaries: [{ season: 2026, amount: 420 }] };
    p.hidden.current = Object.fromEntries(Object.entries(p.hidden.current).map(([key]) => [key, 65]));
    p.scouting.current = 65;
    s.players[p.id] = p; s.rosters[club]!.active.push(p.id);
  }
  return s;
}

it('uses fictional Japanese outcomes and corporate Asian Games without Korean fixed results or callups', () => {
  const past = eventById('2015-premier12')!;
  expect(past.finish).toBeNull(); expect(realFinish(past)).toBeNull();
  expect(eventById('2008-olympics')).toBeUndefined();
  const event = eventsIn(2026).find((row) => row.kind === 'asianGames')!;
  expect(event).toMatchObject({ amateur: true, limit: null, dates: { from: '2026-09-21', to: '2026-09-27' } });
  const s = nationalState(), before = JSON.stringify(s.players);
  const result = finishEvent(s, event);
  expect(result.squad).toEqual([]); expect(result.amateur).toBe(true); expect(result.finish).toBeTruthy();
  expect(result.watch).toBeUndefined(); expect(JSON.stringify(s.players)).toBe(before);
  for (const values of Object.values(NPB_NATIONAL.odds)) expect(values.reduce((sum, [, probability]) => sum + probability, 0)).toBeCloseTo(1);
  expect(internationalOdds('wbc')).toBe(NPB_NATIONAL.odds.wbc);
  expect(internationalCrowdEffect('asianGames')).toEqual({});
});

it('selects Japan nationals, plays JPN through the common engine and never faces itself', () => {
  const s = nationalState(), event = eventsIn(2026).find((row) => row.kind === 'wbc')!;
  const wrongCountry = Object.values(s.players)[0]!;
  wrongCountry.origin.nationality = 'another-country'; wrongCountry.scouting.current = 80;
  const entry = selectNationalTeam(s, event);
  expect(entry.squad).toHaveLength(30); expect(entry.squad).not.toContain(wrongCountry.id);
  entry.finish = 'champion';
  playNationalGames(s, event, entry);
  expect(entry.watch?.country).toEqual({ id: 'JPN', name: NPB_NATIONAL.countryName });
  expect(entry.watch?.games).toHaveLength(8);
  expect(entry.watch?.games.some((game) => game.opp === NPB_NATIONAL.opponent.countryName)).toBe(true);
  expect(entry.watch?.games.some((game) => game.opp === NPB_NATIONAL.countryName)).toBe(false);
  for (const box of entry.watch!.boxes!) expect([box.home, box.away]).toContain('JPN');
  expect(nationalTeamName(s, 'JPN')).toBe(NPB_NATIONAL.countryName);
  const user = s.players[entry.squad[0]!]!;
  s.user = { teamId: user.teamId! } as LeagueState['user'];
  user.service.military = 'pending';
  const decision = nationalDecision(s, event);
  expect(decision?.kind).toBe('national');
  if (decision?.kind === 'national') expect(decision.rows.every((row) => !row.exemption)).toBe(true);
});

it('puts the actual Japanese champion against a Korean guest in the shared Asia Series and saves its mapping', () => {
  const s = nationalState(); s.asiaSeries = true;
  const clone = JSON.parse(JSON.stringify(s)) as LeagueState;
  const series = playAsiaSeries(s, 2026, s.teams[0]!.id)!;
  expect(series).not.toBeNull(); expect(series.games).toHaveLength(7);
  expect(series).toMatchObject({ homeLeague: 'npb', guestLeagues: { npb: 'kbo' } });
  expect(KBO_PROFILE.clubs().map((team) => team.name)).toContain(series.clubs.npb);
  expect(series.exKbo).toBeUndefined();
  expect(series.boxes?.some((box) => [box.home, box.away].includes('NPB') && [box.home, box.away].includes('KBO'))).toBe(true);
  expect(asiaLeagueLabel(series, 'npb')).toBe(NPB_NATIONAL.asia.guestLabel);
  setLocale('ja');
  expect(playAsiaSeries(clone, 2026, clone.teams[0]!.id)).toEqual(series);
  expect(playAsiaSeries(s, 2026, s.teams[0]!.id)).toBeNull();
});

it('provides Japanese competition and country labels in all three display languages', () => {
  for (const row of [resources.country, resources.opponent, resources.guestLeague, ...Object.values(resources.events)]) {
    for (const language of ['ko', 'en', 'ja'] as const) expect(row[language].trim()).not.toBe('');
    expect(row.en).not.toMatch(/[가-힣]/); expect(row.ja).not.toMatch(/[가-힣]/);
  }
});


it('labels fictional corporate careers without creating Korean school or youth tournaments', () => {
  const players = draftClass('npb-amateur-display', 2026);
  const corporate = players.find((p) => p.origin.entryCategory === 'corporate')!;
  expect(corporate).toBeTruthy();
  setLocale('ja');
  const stages = careerStages(corporate, 'npb-amateur-display');
  expect(stages.length).toBeGreaterThan(0);
  expect(stages.every((stage) => stage.kind === 'corporate' && stage.label === '社会人')).toBe(true);
  for (const p of players) for (const stage of careerStages(p, 'npb-amateur-display')) {
    expect(stage.events).toBeUndefined(); expect(stage.youth).toBeUndefined();
  }
});
