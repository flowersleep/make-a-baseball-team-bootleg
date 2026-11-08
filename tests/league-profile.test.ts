import { clubIn, LINEAGE, PARKS } from '../src/league/lineage';
import { farmLevel, farmLevels, farmSettings, squadKeys, militaryFarmTeam } from '../src/league/farm';
import { emptyRoster, type LeagueState } from '../src/league/state';
import { ENGINE, FUTURES } from '../src/league/tuning';
import { engineBaseRates } from '../src/league/engine/calibration';
import { leagueFeatures, currency, salaryCapFor, minimumSalaryFor, foreignNewCapUsd, foreignTotalCapUsd, foreignReplacements, postingSeasons, futuresGamesFor, availableLeagues, expansionTerms, isLeagueId, leagueProfile, profileOf, rules, scheduleShapes } from '../src/rules/profile';
import { eventsIn, internationalCrowd } from '../src/league/international';
import { kyopoLimit, kyopoWinter } from '../src/league/kyopo';
import { featureOpen } from '../src/league/features';
import { careerStages } from '../src/league/amateur';
import { mlbMarket } from '../src/league/posting';
import type { Player } from '../src/model/types';
import { existingTeams, fictionalLabels, FICTIONAL_LABELS, parkFactor } from '../src/league/clubs';
import { kboClubs } from '../src/rules/profiles/kbo-clubs';
import { leagueLayouts, layoutEffects, LAYOUTS, NEUTRAL } from '../src/league/layout';
import { domesticName, domesticNamePool, nameDraftClass } from '../src/league/names';
import * as kboMoney from '../src/rules/kbo2026';
import { rulesFor, rulesOfYear } from '../src/rules/history';
import { money, moneyShort, parseEok } from '../src/ui/format';
import { afterEach, describe, expect, it } from 'vitest';
import { leagueId, setEra, withEra } from '../src/league/era';
import { ELEVEN_CLUB_SCHEDULE, EXPANSION_DEFAULTS, KBO_2026, TWELVE_CLUB_SCHEDULE } from '../src/rules/kbo2026';

// League profile plan, steps 1-2: the KBO is a profile, read through rules(); a game without `league` is the KBO.
describe('league profiles', () => {
  afterEach(() => setEra(null));

  it('reads the KBO tables themselves when a league names no profile', () => {
    setEra({ era: 0 });
    expect(leagueId()).toBe('kbo');
    expect(rules()).toBe(KBO_2026);
    expect(expansionTerms()).toBe(EXPANSION_DEFAULTS);
    expect(scheduleShapes().eleven).toBe(ELEVEN_CLUB_SCHEDULE);
    expect(scheduleShapes().twelve).toBe(TWELVE_CLUB_SCHEDULE);
    expect(leagueProfile().id).toBe('kbo');
    for (const year of [1982, 2015, 2026, 2035]) {
      expect(rulesFor(year)).toEqual(rulesOfYear(year, false));
      expect(salaryCapFor(year)).toBe(kboMoney.salaryCapFor(year));
      expect(minimumSalaryFor(year)).toBe(kboMoney.minimumSalaryFor(year));
      expect(futuresGamesFor(year)).toBe(kboMoney.futuresGamesFor(year));
    }
    expect([foreignNewCapUsd(), foreignTotalCapUsd(), foreignReplacements(), postingSeasons()]).toEqual([
      kboMoney.foreignNewCapUsd(), kboMoney.foreignTotalCapUsd(), kboMoney.foreignReplacements(), kboMoney.postingSeasons(),
    ]);
    expect(leagueProfile().clubData.lineage()).toBe(LINEAGE);
    expect(leagueProfile().clubData.historicParks()).toBe(PARKS);
    expect(clubIn('lg', 1982)).toEqual(LINEAGE.find((club) => club.id === 'lg')!.eras[0]);
    expect(existingTeams()).toEqual(kboClubs());
    expect(existingTeams()).not.toBe(existingTeams());
    expect(fictionalLabels()).toBe(FICTIONAL_LABELS);
    expect(parkFactor('lg')).toBe(0.94);
    expect(parkFactor('new-club')).toBe(1);
    expect(leagueLayouts()).toBe(LAYOUTS);
    expect(domesticNamePool()).toBe('ko');
    const noNames: Parameters<typeof nameDraftClass>[0] = [];
    expect(nameDraftClass(noNames, 'names')).toBe(noNames);
    let draws = 0;
    expect(domesticName(() => { draws++; return 0.5; }, new Set()).name).toBeTruthy();
    expect(draws).toBeGreaterThan(0);
    expect(farmLevels()).toHaveLength(1);
    expect(farmLevel().rosterKey).toBe('futures');
    expect(farmSettings()).toBe(FUTURES);
    expect(squadKeys()).toEqual(['active', 'futures', 'third']);
    expect(emptyRoster()).toEqual({ active: [], futures: [], third: [] });
    expect(militaryFarmTeam()).toBe('sangmu');
    expect(engineBaseRates()).toEqual({ ...ENGINE.base, advance: 1 });
    expect(currency().code).toBe('KRW');
    expect(currency().storageUnit).toBe(10_000);
    expect(money(0)).toBe('-');
    for (const amount of [-12345, 1, 9999, 10000, 17500, 646000]) {
      expect(money(amount)).toBe(currency().format(amount, false, 'krw'));
      expect(moneyShort(amount)).toBe(currency().format(amount, true, 'krw'));
      expect(currency().offerInput.toInput(amount)).toBe(Math.round(amount / 1000) / 10);
    }
    expect(currency().offerInput.fromInput(12.345)).toBe(123500);
    expect(currency().offerInput.fromInput(NaN)).toBe(0);
    expect(parseEok('1,200억')).toBe(1200);
    expect(parseEok('12..5')).toBeNull();
  });

  it('only the KBO is playable in this build, and another league is an error, not the KBO', () => {
    expect(availableLeagues()).toEqual(['kbo']);
    expect(() => profileOf('npb')).toThrow(/npb/);
    setEra({ league: 'mlb' });
    expect(leagueId()).toBe('mlb');
    for (const read of [rules, farmLevels, engineBaseRates, leagueFeatures, currency, existingTeams, fictionalLabels, leagueLayouts, domesticNamePool, () => rulesFor(2026), () => salaryCapFor(2026), () => minimumSalaryFor(2026),
      foreignNewCapUsd, foreignTotalCapUsd, foreignReplacements, postingSeasons, () => futuresGamesFor(2026)]) {
      expect(read).toThrow(/mlb/);
    }
  });

  it('withEra keeps the league in force around a carried league', () => {
    setEra({ era: -10 });
    const inside = withEra({ league: 'npb' }, () => leagueId());
    expect(inside).toBe('npb');
    expect(leagueId()).toBe('kbo');
    expect(rulesFor(2016)).toEqual(rulesOfYear(2026, false));
    const profile = profileOf();
    const annual = profile.rulesOfYear;
    const cap = profile.money.salaryCapFor;
    const clubs = profile.clubs;
    const lineage = profile.clubData.lineage;
    const layouts = profile.clubData.layouts;
    const kboEffect = layoutEffects(NEUTRAL);
    try {
      profile.rulesOfYear = (year, history) => ({ ...annual(year, history), gamesPerClub: 123 });
      profile.money.salaryCapFor = () => 456;
      profile.clubs = () => [];
      profile.clubData.lineage = () => [];
      expect(clubIn('lg', 1982)).toBeNull();
      const otherParks = { neutral: NEUTRAL };
      profile.clubData.layouts = () => otherParks;
      expect(existingTeams()).toEqual([]);
      expect(layoutEffects(NEUTRAL)).toEqual({ hr: 0, babip: 0 });
      expect(rulesFor(2016).gamesPerClub).toBe(123);
      expect(salaryCapFor(2016)).toBe(456);
      expect(withEra({ historical: true }, () => rulesFor(1982).year)).toBe(1982);
    } finally {
      profile.rulesOfYear = annual;
      profile.money.salaryCapFor = cap;
      profile.clubs = clubs;
      profile.clubData.lineage = lineage;
      profile.clubData.layouts = layouts;
    }
    expect(layoutEffects(NEUTRAL)).toEqual(kboEffect);
    expect(existingTeams()).toHaveLength(10);
    expect(() => withEra({ league: 'npb' }, () => rulesFor(2026))).toThrow(/npb/);
    expect(leagueId()).toBe('kbo');
  });

  it('recognises league ids and honours disabled subsystems without generating records or drawing RNG', () => {
    expect(isLeagueId('kbo')).toBe(true);
    expect(isLeagueId('KBO')).toBe(false);
    expect(isLeagueId(undefined)).toBe(false);
    const profile = profileOf();
    const features = profile.features;
    const levels = profile.farm.levels;
    const engine = profile.engine;
    try {
      profile.features = { amateurCareer: false, nationalTeams: false, overseasKoreans: false, overseasMoves: false, asiaSeries: false };
      expect(eventsIn(2026)).toEqual([]);
      expect(internationalCrowd([{ id: '2026-wbc', finish: 'champion' }], '2026-04-01')).toBe(1);
      expect(featureOpen('asiaSeries', 2026)).toBe(false);
      expect(kyopoLimit(1983)).toBeNull();
      const empty = {} as LeagueState;
      kyopoWinter(empty, 1983);
      expect(empty).toEqual({});
      expect(careerStages({} as Player)).toEqual([]);
      let draws = 0;
      expect(mlbMarket({} as Player, 2026, () => { draws++; return 0.5; })).toBeNull();
      expect(draws).toBe(0);
      profile.engine = { ...engine, hr: 0.5 };
      expect(engineBaseRates().hr).toBe(ENGINE.base.hr * 0.5);
      profile.farm.levels = [...levels, ...levels];
      expect(farmLevels).toThrow(/exactly one/);
      expect(() => futuresGamesFor(2026)).toThrow(/exactly one/);
    } finally {
      profile.features = features;
      profile.farm.levels = levels;
      profile.engine = engine;
    }
    expect(engineBaseRates()).toEqual({ ...ENGINE.base, advance: 1 });
    expect(eventsIn(2026).length).toBeGreaterThan(0);
  });
});
