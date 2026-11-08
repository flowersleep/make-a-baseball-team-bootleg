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
import { projectProfileMajorPayroll } from '../src/league/profile-major-payroll';
import { MLB_FOUNDING_BUDGETS } from '../src/rules/profiles/mlb-founding';

/** A documented test GM strategy using only offers accepted by the real trade screen.
 * Keeping salaries within the selected founding plan does not grant money or alter CPU policy. */
export function manageStudyTeam(s: LeagueState): number {
  if (s.league !== 'mlb' || !s.user || s.phase !== 'regular' || s.pending) return 0;
  let made = fillStudyReserve(s);
  const me = s.user.teamId, plan = MLB_FOUNDING_BUDGETS[s.user.settings.financePlan ?? 'standard'];
  const limit = Math.min(plan.payroll, s.user.payrollBudget);
  for (let attempt = 0; attempt < 40; attempt++) {
    if ((projectProfileMajorPayroll(s, me, s.year)?.major ?? 0) <= limit) break;
    const reserve = new Set(s.majorRoster!.reserve[me]);
    const ours = tradableOf(s, me).filter(p => reserve.has(p.id) && available(s, p.id))
      .sort((a,b) => salaryIn(b,s.year)-salaryIn(a,s.year) || tradeValue(s,a)-tradeValue(s,b));
    const context = createClubStrategyContext(s);
    let traded = false;
    for (const team of s.teams) {
      if (team.id === me) continue;
      const offer = { strategy: clubStrategy(s, team.id, context), kept: aiNotForSale(s, team.id, context) };
      const theirs = new Set(s.majorRoster!.reserve[team.id]);
      const candidates = tradableOf(s, team.id).filter(p => theirs.has(p.id) && !offer.kept.includes(p.id) && available(s,p.id))
        .sort((a,b) => salaryIn(a,s.year)-salaryIn(b,s.year) || tradeValue(s,a)-tradeValue(s,b));
      for (const give of ours) {
        for (const get of candidates) {
          if (isPitcher(give) !== isPitcher(get) || give.position === 'C' && get.position !== 'C' ||
              salaryIn(get,s.year) >= salaryIn(give,s.year)) continue;
          if (!checkTrade(s, team.id, [give.id], [get.id], {}, offer).accepted) continue;
          apply(s, { kind: 'trade', teamId: team.id, give: [give.id], get: [get.id] });
          made++; traded = true; break;
        }
        if (traded) break;
      }
      if (traded) break;
    }
    if (!traded) break;
  }
  return made;
}

/** A rescue player must repair the inherited organization. Exercise the existing trade screen's
 * legal, CPU-accepted offers before the deadline; do not grant cash or bypass a roster check. */
export function fillStudyReserve(s: LeagueState): number {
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

