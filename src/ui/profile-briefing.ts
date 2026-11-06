import { briefing } from '../league/briefing';
import type { LeagueState } from '../league/state';
import { currency } from '../rules/profile';
import { npbUi } from './profile-copy';

/** Briefings use the original numeric quote, before a Korean unit is baked into the text.
 * No FX conversion or rounding back from a formatted Korean amount is involved. */
export function profileBriefing(state: LeagueState) {
  if (!npbUi()) return briefing(state);
  return briefing(state, (amount) => currency().format(amount, false, 'jpy'))
    // This legacy recommendation counts foreign ownership/replacement slots, not NPB registration.
    .filter((item) => item.id !== 'foreign-open');
}
