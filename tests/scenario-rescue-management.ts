import type { LeagueState } from '../src/league/state';
import { orgPlayers } from '../src/league/state';
import { apply } from '../src/league/actions';
import { canRelease, checkTrade, tradableOf, tradeValue } from '../src/league/trade';
import { salaryIn } from '../src/league/contracts';
import { available } from '../src/league/manager';
import { clubStrategy, createClubStrategyContext } from '../src/league/strategy';
import { aiNotForSale } from '../src/league/nfs';
import { majorRegistrationAvailable, majorRosterLimits } from '../src/league/profile-major-roster';
import { profileCalendarDate } from '../src/league/profile-calendar';
import { isPitcher } from '../src/league/players';

/** A rescue player must repair the inherited organization. Exercise the existing trade screen's
 * legal, CPU-accepted offers before the deadline; do not grant cash or bypass a roster check. */
export function manageRescueRoster(s: LeagueState): number {
  if (s.league !== 'mlb' || !s.user || s.phase !== 'regular' || s.pending) return 0;
  const me = s.user.teamId;
  let made = 0;
  for (let attempt = 0; attempt < 14 && s.majorRoster!.reserve[me]!.length < 40; attempt++) {
    const reserve = new Set(s.majorRoster!.reserve[me]);
    const ours = tradableOf(s, me).filter(p => available(s, p.id)).sort((a,b) => tradeValue(s,b)-tradeValue(s,a));
    const giveMajor = ours.filter(p => reserve.has(p.id)).slice(0,12);
    const giveMinor = ours.filter(p => !reserve.has(p.id)).slice(0,6);
    let accepted = false;
    const context = createClubStrategyContext(s);
    for (const team of s.teams) {
      if (team.id === me) continue;
      const offer = { strategy: clubStrategy(s, team.id, context), kept: aiNotForSale(s, team.id, context) };
      const their = new Set(s.majorRoster!.reserve[team.id]);
      const candidates = tradableOf(s, team.id).filter(p => !offer.kept.includes(p.id) && their.has(p.id) && available(s,p.id))
        .sort((a,b) => salaryIn(a,s.year)-salaryIn(b,s.year) || tradeValue(s,a)-tradeValue(s,b)).slice(0,8);
      for (let i=0;i<candidates.length-1 && !accepted;i++) for (let j=i+1;j<candidates.length && !accepted;j++) {
        const get = [candidates[i]!,candidates[j]!];
        for (const major of giveMajor) {
          if (get.reduce((sum,p)=>sum+salaryIn(p,s.year),0) > salaryIn(major,s.year)) continue;
          for (const minor of giveMinor) {
            const give = [major.id,minor.id], ids = get.map(p=>p.id);
            if (!checkTrade(s,team.id,give,ids,{},offer).accepted) continue;
            apply(s,{kind:'trade',teamId:team.id,give,get:ids});
            made++; accepted=true; break;
          }
          if (accepted) break;
        }
      }
      if (accepted) break;
    }
    if (!accepted) break;
  }
  // Existing player objects and contracts only, and the 175-player organization is unchanged.
  if (orgPlayers(s,me).length > 175) throw new Error('Rescue management exceeded organization size');
  return made;
}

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
