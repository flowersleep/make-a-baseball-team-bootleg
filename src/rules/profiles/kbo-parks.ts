import type { ParkLayout } from '../../league/layout';

const lay = (dist: number[], wall: number | number[]): ParkLayout => ({ dist, wall: typeof wall === 'number' ? dist.map(() => wall) : wall });
/** Today's parks by club (S121: club and press figures; the alleys of 고척 and 라이온즈파크 are estimates). */
export const KBO_LAYOUTS: Record<string, ParkLayout> = {
  lg: lay([100, 120, 125, 120, 100], 2.6),
  doosan: lay([100, 120, 125, 120, 100], 2.6),
  kiwoom: lay([99, 113, 122, 113, 99], 4),
  ssg: lay([95, 115, 120, 115, 95], 2.8),
  kt: lay([98, 115, 120, 115, 98], 4),
  lotte: lay([95.8, 113, 120.5, 113, 95.8], 4.8),
  samsung: lay([99.5, 107, 122.5, 107, 99.5], 3.6),
  kia: lay([99, 117, 121, 117, 99], 3.4),
  nc: lay([101, 123, 122, 123, 101], 3.3),
  // The 8 m "monster wall" runs along right field only (fine grid: the last four points).
  hanwha: lay([99, 104, 108, 111, 113, 115, 117, 119, 121, 122, 120, 118, 116, 114, 112, 106, 101, 97, 95], [2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 8, 8, 8, 8]),
};

export const KBO_NEUTRAL: ParkLayout = lay([98, 117, 122, 117, 98], 3.4);
