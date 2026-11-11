import { describe, expect, it } from 'vitest';
import { parseProfileCli, profileLeagueArgument } from '../scripts/profile-cli';
import { assessProfileRates, combineProfileTotals, profileRates } from '../scripts/profile-metrics';
import { emptyBat, emptyPit } from '../src/league/state';

describe('reproducible profile studies', () => {
  it('keeps the legacy positional commands separate and rejects misspelled study flags', () => {
    expect(profileLeagueArgument(['run', 'A', '3'])).toBeUndefined();
    expect(parseProfileCli('balance', ['--league=mlb', '--seeds', '3', '--fresh'])).toMatchObject({
      league: 'mlb', seeds: 3, seasons: 10, fresh: true,
    });
    expect(() => parseProfileCli('balance', ['--league', 'mlb', '--season', '10'])).toThrow('Unknown option');
    expect(() => parseProfileCli('balance', ['--league', 'MLB'])).toThrow();
    expect(() => parseProfileCli('balance', ['--league', 'npb', '--seeds', '0'])).toThrow();
    expect(() => parseProfileCli('balance', ['--league', 'npb', '--seeds', '3', '--seeds', '4'])).toThrow();
  });
  it('weights season rates by opportunities rather than averaging unequal seasons', () => {
    const first = { bat: { ...emptyBat(), pa: 120, ab: 100, h: 20, r: 40, hr: 8, bb: 10, k: 25 },
      pit: { ...emptyPit(), er: 30, outs: 270 }, pitcherBat: { ...emptyBat(), ab: 10, h: 1 }, games: 10, ties: 1, extra: 2 };
    const second = { bat: { ...emptyBat(), pa: 360, ab: 300, h: 90, r: 140, hr: 22, bb: 30, k: 75 },
      pit: { ...emptyPit(), er: 90, outs: 810 }, pitcherBat: { ...emptyBat(), ab: 30, h: 5 }, games: 30, ties: 1, extra: 2 };
    expect(profileRates(combineProfileTotals([first, second]))).toMatchObject({
      AVG: .275, 'R/G': 2.25, 'HR/G': .375, ERA: 3, 'tie%': 5, 'extra%': 10, pitcherAVG: .15,
    });
  });
  it('enforces the adopted tolerances while leaving unbounded observations visible', () => {
    const rows = assessProfileRates({ AVG: .256, 'R/G': 4.13, 'K%': 23.01, OBP: .9 },
      { AVG: .25, 'R/G': 4, 'K%': 22, OBP: .32 });
    expect(rows.map(row => row.passed)).toEqual([false, false, false, null]);
  });
});
