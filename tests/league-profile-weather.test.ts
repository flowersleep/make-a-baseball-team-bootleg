import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const trace = vi.hoisted(() => ({ seeds: [] as string[], draws: [] as number[] }));
vi.mock('../src/draftroom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/draftroom')>();
  return { ...actual, rng: vi.fn((seed: string) => {
    trace.seeds.push(seed); const original = actual.rng(seed);
    return () => { const value = original(); trace.draws.push(value); return value; };
  }) };
});
import { rng } from '../src/draftroom';
import { setEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { NPB_WEATHER, NPB_CLIMATES, NPB_CITY_ZONES } from '../src/rules/profiles/npb-weather';
import { NPB_CLUBS } from '../src/rules/profiles/npb-clubs';
import { weatherFor, rainDuring, typhoonOn, typhoonDay, postpone, zoneOf } from '../src/league/weather';
import * as beforeProfile from './fixtures/kbo-weather-before-profile';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { nativeWeatherRepairNote, weatherMessage } from '../src/league/weather-messages';
import { profileWeatherAlertView } from '../src/ui/profile-weather';
import resource from '../src/i18n/profiles/weather.json';

const undo: (() => void)[] = [];
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra(null); });
afterEach(() => { while (undo.length) undo.pop()!(); setEra(null); vi.unstubAllEnvs(); vi.clearAllMocks(); });
const fixture = () => { setEra({ league: 'npb' }); return buildNpbProfileFixture().snapshot!.state as LeagueState; };
function weatherUser(s: LeagueState, teamId: string, cityId = '') {
  // This administrative fixture exercises only weather/alerts/ledger, not a playable roster.
  s.user = { teamId, settings: { cityId }, fund: 200_000, facilities: {}, ledger: [] } as unknown as NonNullable<LeagueState['user']>;
}
function sampled<T>(fn: () => T) {
  trace.seeds = []; trace.draws = [];
  const value = fn();
  return { value: structuredClone(value), seeds: [...trace.seeds], draws: [...trace.draws] };
}

describe('explicit profile weather and original KBO parity', () => {
  it('keeps KBO results, stream creation order and each draw equal to the frozen original', () => {
    const s = fixture(); s.league = 'kbo'; s.teams = KBO_PROFILE.clubs();
    s.players = {}; s.rosters = {}; weatherUser(s, 'lotte', 'busan'); setEra(s);
    const dates = ['03-15', '06-15', '07-15', '08-15', '09-15', '11-15'];
    for (let seed = 0; seed < 12; seed++) for (const day of dates) for (const home of ['lotte', 'samsung', 'lg', 'kiwoom']) {
      s.seed = `weather-reference-${seed}`;
      const game = { id: `${seed}-${day}-${home}`, date: `${s.year}-${day}`, home, away: 'nc' };
      expect(sampled(() => [weatherFor(s, game), rainDuring(s, game), [...(typhoonOn(s, game.date) ?? [])]]))
        .toEqual(sampled(() => [beforeProfile.weatherFor(s, game), beforeProfile.rainDuring(s, game), [...(beforeProfile.typhoonOn(s, game.date) ?? [])]]));
    }
    // Compare stateful damage and makeup behavior, including ledger/alerts and a July no-DH month.
    for (const date of [`${s.year}-08-15`, `${s.year}-09-15`]) for (let seed = 0; seed < 150; seed++) {
      const a = structuredClone(s), b = structuredClone(s); a.seed = b.seed = `weather-damage-${seed}`;
      const aTrace = sampled(() => typhoonDay(a, date)), bTrace = sampled(() => beforeProfile.typhoonDay(b, date));
      expect(aTrace).toEqual(bTrace); expect(a).toEqual(b);
    }
    for (const month of ['06', '07', '09']) {
      const a = structuredClone(s), b = structuredClone(s);
      a.next = b.next = 0;
      a.schedule = [{ id: 'a', date: `${s.year}-${month}-10`, home: 'lotte', away: 'lg' }, { id: 'b', date: `${s.year}-${month}-11`, home: 'lotte', away: 'lg' }];
      b.schedule = structuredClone(a.schedule);
      postpone(a, 'rain', a.schedule[0]!.date); beforeProfile.postpone(b, 'rain', b.schedule[0]!.date);
      expect(a).toEqual(b);
    }
  });

  it('covers every existing club and both expansion city selections with profile-native zones', () => {
    const s = fixture();
    expect(Object.keys(NPB_WEATHER.typhoon.path)).toEqual(Object.keys(NPB_CLIMATES));
    for (const club of NPB_CLUBS) expect(zoneOf(s, club.id)).toBe(club.zone);
    for (const [city, zone] of Object.entries(NPB_CITY_ZONES)) {
      weatherUser(s, 'my-expansion', city); expect(zoneOf(s, 'my-expansion')).toBe(zone);
      s.twelve = { teamId: 'other-expansion', cityId: city } as NonNullable<LeagueState['twelve']>;
      expect(zoneOf(s, 'other-expansion')).toBe(zone);
    }
  });

  it('skips all weather draws for domes regardless of display name, including ID fallback', () => {
    const s = fixture();
    for (const club of NPB_CLUBS.filter((club) => club.dome)) {
      const park = s.teams.find((team) => team.id === club.id)!.stadium;
      park.name = 'User-named park'; weatherUser(s, club.id);
      for (const size of ['dome', undefined] as const) {
        // Missing size is defensive legacy-data coverage, not a currently valid new-save shape.
        if (size) park.size = size; else delete (park as Partial<typeof park>).size;
        vi.mocked(rng).mockClear();
        const game = { id: `dome-${club.id}`, date: '2027-08-15', home: club.id, away: 'npb-c02' };
        expect(weatherFor(s, game)).toBeNull(); expect(rainDuring(s, game)).toBeNull(); typhoonDay(s, game.date);
        expect(rng).not.toHaveBeenCalled(); expect(s.user!.ledger).toEqual([]);
      }
    }
  });

  it('does not let a renamed open-air stadium evade weather, and null explicitly disables it', () => {
    const s = fixture(), home = 'npb-c02'; s.teams.find((team) => team.id === home)!.stadium.name = 'My Dome 돔';
    const game = { id: 'open-air', date: '2027-03-15', home, away: 'npb-c01' };
    vi.mocked(rng).mockReturnValueOnce(() => 0);
    expect(weatherFor(s, game)).not.toBeNull();
    undo.push(registerProfileForTest({ ...NPB_PROFILE, id: 'mlb', version: 'weather-off-test', weather: null }));
    s.league = 'mlb'; setEra(s); weatherUser(s, home); vi.mocked(rng).mockClear();
    expect(weatherFor(s, game)).toBeNull(); expect(rainDuring(s, game)).toBeNull(); expect(typhoonOn(s, game.date)).toBeNull();
    typhoonDay(s, game.date); expect(rng).not.toHaveBeenCalled(); expect(s.user!.ledger).toEqual([]);
  });

  it('stores yen repair cost and projects the same amount in all three languages without rewriting saves', () => {
    const s = fixture(); weatherUser(s, 'npb-c02');
    // Force landfall in all four zones, then damage and a midpoint repair cost.
    const original = vi.mocked(rng).getMockImplementation()!;
    vi.mocked(rng).mockImplementation((seed: string) => { let draw = 0; return () => seed.includes('|typhoon-damage|') && draw++ > 0 ? 0.5 : 0; });
    try { typhoonDay(s, '2026-08-15'); } finally { vi.mocked(rng).mockImplementation(original); }
    expect(s.user!.fund).toBe(190_000); expect(s.user!.ledger.at(-1)!.amount).toBe(-10_000);
    const alert = s.alerts!.at(-1)!;
    expect(alert.lines).toContain(nativeWeatherRepairNote(10_000, 10_000, 'JPY'));
    const stored = JSON.stringify(s);
    for (const locale of ['ko', 'en', 'ja'] as const) {
      const view = profileWeatherAlertView(s, alert, locale);
      expect(view.lines.at(-1)).toContain('JPY 100,000,000');
      if (locale !== 'ko') expect(view.lines.at(-1)).not.toMatch(/[가-힣]/);
      expect(profileWeatherAlertView({ league: 'kbo' }, alert, locale)).toBe(alert);
      expect(profileWeatherAlertView(s, { ...alert, id: 'user-note' }, locale).lines).toEqual(alert.lines);
    }
    expect(JSON.stringify(s)).toBe(stored);
  });

  it('has matching placeholders and explicit model limitations in Korean, English and Japanese', () => {
    const tokens = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const row of Object.values(resource)) {
      expect(Object.keys(row).sort()).toEqual(['en', 'ja', 'ko']);
      expect(tokens(row.en)).toEqual(tokens(row.ko)); expect(tokens(row.ja)).toEqual(tokens(row.ko));
      expect(row.en).not.toMatch(/[가-힣]/); expect(row.ja).not.toMatch(/[가-힣]/);
    }
    expect(weatherMessage('geometryModel', {}, 'en')).toContain('not surveyed');
    expect(weatherMessage('weatherModel', {}, 'en')).toContain('game assumptions');
  });
});
