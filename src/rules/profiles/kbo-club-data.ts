/* KBO club assignments and attendance data, formerly in the shared league modules. */
import { k as __i18n_k } from '../../i18n/index';
import type { TeamId } from '../../model/types';
import type { ClubState } from '../../league/state';

export const KBO_ALL_STAR_FIRST_SIDE = ['ssg', 'lotte', 'samsung', 'doosan', 'kt'];

export const KBO_NATURAL_RIVALS: [TeamId, TeamId][] = [
  ['lg', 'doosan'],
  ['lotte', 'nc'],
  ['samsung', 'kia'],
  ['ssg', 'kt'],
  ['hanwha', 'kiwoom'],
];

export const KBO_POPULARITY: Record<TeamId, number> = {
  samsung: 26_000,
  lg: 24_500,
  lotte: 23_500,
  doosan: 21_500,
  ssg: 18_500,
  hanwha: 20_500,
  kia: 17_500,
  kt: 14_000,
  kiwoom: 11_500,
  nc: 11_500,
};

/** League-wide attendance relative to 2025 (real per-game averages; 2020–21 treated as a normal year). */
export const KBO_BOOM: Record<number, number> = {
  2015: 0.6, 2016: 0.68, 2017: 0.68, 2018: 0.66, 2019: 0.6, 2020: 0.6, 2021: 0.6, 2022: 0.55, 2023: 0.66, 2024: 0.87, 2025: 1,
};
/** 1.9.6, a league that plays history: the per-game average of each season before 2015 against 2025's 17,101 (KBO
    yearly totals over the games played: 5,995 in 1982, 10,728 at the 1995 peak, 4,382 in 2004, 13,451 in 2012;
    RULES.md S110). Money stays in today's terms; the parents covered the gap, as they did. */
export const KBO_HISTORIC_BOOM: Record<number, number> = {
  1982: 0.35, 1983: 0.44, 1984: 0.43, 1985: 0.38, 1986: 0.35, 1987: 0.39, 1988: 0.38, 1989: 0.4, 1990: 0.44, 1991: 0.46, 1992: 0.51, 1993: 0.52, 1994: 0.52, 1995: 0.63, 1996: 0.52, 1997: 0.45, 1998: 0.31,
  1999: 0.36, 2000: 0.28, 2001: 0.33, 2002: 0.26, 2003: 0.3, 2004: 0.26, 2005: 0.39, 2006: 0.35, 2007: 0.48, 2008: 0.61, 2009: 0.65, 2010: 0.65, 2011: 0.75, 2012: 0.79, 2013: 0.65, 2014: 0.66,
};
export const kboSponsor = (teamId: string, startYear: number): ClubState['sponsor'] =>
  teamId === 'kiwoom' ? { name: __i18n_k("league.fans.sponsor.name.44ede046"), annual: 1_100_000, until: startYear + 2 } : undefined;
