import { leagueProfile } from '../rules/profile';
import type { GameIn } from './engine/types';
import { framingWeight } from './board';

/** Domestic games with an explicit profile policy share the existing engine's framing model.
 * Returning no properties preserves legacy direct-call inputs, including Korean historical games.
 * International competitions keep their separate common model; replay frames never recalculate calls. */
export function profileFraming(year: number): Pick<GameIn, 'framing'> {
  return leagueProfile().umpiring ? { framing: framingWeight(year) } : {};
}
