import { afterEach, describe, expect, it } from 'vitest';
import { leagueId, setEra, withEra } from '../src/league/era';
import { ELEVEN_CLUB_SCHEDULE, EXPANSION_DEFAULTS, KBO_2026, TWELVE_CLUB_SCHEDULE } from '../src/rules/kbo2026';
import { availableLeagues, expansionTerms, isLeagueId, leagueProfile, profileOf, rules, scheduleShapes } from '../src/rules/profile';

// League profile plan, step 1: the KBO is a profile, read through rules(); a game without `league` is the KBO.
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
  });

  it('only the KBO is playable in this build, and another league is an error, not the KBO', () => {
    expect(availableLeagues()).toEqual(['kbo']);
    expect(() => profileOf('npb')).toThrow(/npb/);
    setEra({ league: 'mlb' });
    expect(leagueId()).toBe('mlb');
    expect(() => rules()).toThrow(/mlb/);
  });

  it('withEra keeps the league in force around a carried league', () => {
    setEra({ era: -10 });
    const inside = withEra({ league: 'npb' }, () => leagueId());
    expect(inside).toBe('npb');
    expect(leagueId()).toBe('kbo');
  });

  it('recognises league ids', () => {
    expect(isLeagueId('kbo')).toBe(true);
    expect(isLeagueId('KBO')).toBe(false);
    expect(isLeagueId(undefined)).toBe(false);
  });
});
