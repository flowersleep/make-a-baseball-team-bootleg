import type { LeagueState } from '../src/league/state';
import { apply } from '../src/league/actions';
import { canRelease, tradeValue } from '../src/league/trade';
import { majorRegistrationAvailable, majorRosterLimits } from '../src/league/profile-major-roster';
import { profileCalendarDate } from '../src/league/profile-calendar';
import { isPitcher } from '../src/league/players';

export { fillProfileReserveByTrade as manageRescueRoster } from '../src/league/profile-reserve-trades';

/** The ward scenario deliberately fills the injured list. Exercise the existing user
 * release action when its full 40-man list blocks a replacement. Wages and waivers remain. */
export function manageWardRoster(s: LeagueState, error: unknown): boolean {
  if (s.league !== 'mlb' || !s.user || s.user.settings.scenario !== 'ward' ||
      (error as { teamId?: string })?.teamId !== s.user.teamId) return false;
  const reserve = s.majorRoster?.reserve[s.user.teamId];
  if (!reserve) return false;
  const date = profileCalendarDate(s), limits = majorRosterLimits(s, date)!;
  const legal = reserve.filter(id => majorRegistrationAvailable(s, s.user!.teamId, id, date));
  const pitchers = legal.filter(id => isPitcher(s.players[id]!)).length;
  const missing = Math.max(0, limits.minimum - (legal.length - pitchers + Math.min(pitchers, limits.pitchers)));
  if (!missing || 40 - reserve.length >= missing) return false;
  const candidate = reserve.map(id => s.players[id]!).filter(p => s.injuries[p.id]?.onList && !canRelease(s, p.id))
    .sort((a, b) => s.injuries[b.id]!.until.localeCompare(s.injuries[a.id]!.until) || tradeValue(s, a) - tradeValue(s, b))[0];
  if (!candidate) return false;
  apply(s, { kind: 'release', id: candidate.id });
  if (s.majorRoster!.reserve[s.user.teamId]!.length >= reserve.length) throw new Error('Ward release did not free a reserve place');
  return true;
}
