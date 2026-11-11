import type { LeagueState } from './state';
import { orgPlayers } from './state';
import { apply } from './actions';
import { checkTrade, tradableOf, tradeValue, tradeWindow } from './trade';
import { salaryIn } from './contracts';
import { available } from './manager';
import { clubStrategy, createClubStrategyContext, planGuard } from './strategy';
import { aiNotForSale } from './nfs';

/** Fill reserve depth through ordinary accepted two-for-two trades: one reserve player and
 * one minor player for two reserve players, without increasing annual salary or organization size.
 * Used by the rescue scenario's unattended GM and the same public-action study strategy. */
export function fillProfileReserveByTrade(s: LeagueState): number {
  if (s.league !== 'mlb' || !s.user || s.phase !== 'regular' || s.pending || tradeWindow(s)) return 0;
  const me = s.user.teamId;
  if (!s.majorRoster?.reserve[me]) return 0;
  let made = 0;
  for (let attempt = 0; attempt < 40 && s.majorRoster!.reserve[me]!.length < 40; attempt++) {
    const reserve = new Set(s.majorRoster!.reserve[me]);
    const ours = tradableOf(s, me).filter(p => available(s, p.id)).sort((a,b) => tradeValue(s,b)-tradeValue(s,a));
    const giveMajor = ours.filter(p => reserve.has(p.id));
    const giveMinor = ours.filter(p => !reserve.has(p.id)).slice(0,6);
    let accepted = false;
    const context = createClubStrategyContext(s);
    const ownPlan = clubStrategy(s, me, context);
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
            if (planGuard(s, me, ownPlan, [major, minor], get)) continue;
            const give = [major.id,minor.id], ids = get.map(p=>p.id);
            if (!checkTrade(s,team.id,give,ids,{},false,offer).accepted) continue;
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

