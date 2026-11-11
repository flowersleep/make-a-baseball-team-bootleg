import { requiredRule } from '../rules/access';
import { leagueFeatures, postingSeasons, rules } from '../rules/profile';
import { rulesFor } from '../rules/history';
import { k as __i18n_k } from '../i18n/index';
/* The posting system (포스팅, RULES.md §4): after seven seasons a player may ask his club to post him
   to the major leagues. A club posts at most one player a winter. If a major league club signs him in
   the 30-day window, his KBO club receives a release fee from the guaranteed value (20% of the first
   $25M, 17.5% of the next $25M, 15% above $50M); if nobody signs him, he returns to his club.

   Interest and money in the game come from the public scouting grade and age (game assumption,
   anchored on recent deals: two-year deals for fringe players, four to six years for stars). */
import { hashUnit, rng } from '../draftroom';
import type { Player, PlayerId, TeamId } from '../model/types';
import { storedFromUsd, contractPolicy, overseasDestinationAllowed, overseasFaEligible } from './contracts';
import { usd } from './foreign';
import { eulreul, iga } from './josa';
import { isFreeAgent, leaveLeague } from './offseason';
import { ageIn, isForeign } from './players';
import { orgPlayers, type LeagueState } from './state';
import { logTransaction } from './trade';
import { milestone, unlock } from './milestones';
import { NPB_MOVE, POSTING } from './tuning';
import { postingAlert } from './alerts';
import { moveNews } from './movenews';
import { joinMlb, joinNpb } from './mlb';
import { staysHome } from './abroad';
import { openProfilePosting, pendingProfilePosting, postingMarketPolicy, postingMarketText, profilePostingState, registerProfileInternational, settleProfilePostings } from './profile-posting';
import { profileCalendarDate } from './profile-calendar';

const P = () => requiredRule('posting');

export interface PostingResult {
  id: PlayerId;
  teamId: TeamId;
  /** Signed: guaranteed years and dollars, and the fee his club receives (dollars). */
  deal: { years: number; total: number; fee: number } | null;
  pending?: { openedOn: string; deadline: string; scheduled?: boolean };
  minorDeal?: { bonusUSD: number; feeUSD: number; clubId: string; signedOn: string };
}

/** Release fee for a guaranteed major league contract (US dollars). */
export function postingFee(total: number): number {
  if (!rules().posting) return 0;
  let fee = 0,
    rest = total,
    from = 0;
  for (const tier of P().feeTiers) {
    const span = tier.upTo === null ? rest : Math.min(rest, tier.upTo - from);
    fee += span * tier.rate;
    rest -= span;
    from = tier.upTo ?? from;
    if (rest <= 0) break;
  }
  return Math.round(fee);
}

/** Players who could be posted this winter and want to go: seven seasons, good enough, young enough. */
export function postingCandidates(s: LeagueState, teamId: TeamId, next: number): Player[] {
  if (!leagueFeatures().overseasMoves || !rules().posting) return [];
  const profileMarket = postingMarketPolicy();
  if (profileMarket && profileCalendarDate(s) > `${next - 1}-${profileMarket.application.closing}`) return [];
  // 1.9.5: no posting before the 1998 Korea–US agreement in a league that plays history.
  if (!rulesFor(next - 1).posting) return [];
  return orgPlayers(s, teamId)
    .filter(
      (p) =>
        !isForeign(p) &&
        p.status === 'active' &&
        !pendingProfilePosting(s, p.id) &&
        p.contract?.kind !== 'development' &&
        p.service.creditedSeasons >= postingSeasons() &&
        p.service.lastFreeAgencyAt === undefined &&
        (p.service.postedIn === undefined || (contractPolicy()?.posting.retryNextWinter && p.service.postedIn < next - 1)) &&
        !(p.contract?.kind === 'freeAgent' || p.contract?.kind === 'multiYear') &&
        p.scouting.current >= POSTING.minGrade &&
        ageIn(p, next) <= POSTING.maxAge &&
        // Not everyone dreams of the majors (2.0.78: the better he is, the likelier); and one talked round lately does
        // not ask (2.0.37, abroad.ts).
        hashUnit(`${p.id}-mlb-dream`) < postingWants(p) &&
        !staysHome(s, p.id, next) &&
        // 2.0.67 (the user's request): a free agent this winter does not ask to be posted — he goes abroad as a free
        // agent if he wants to (fa.ts abroadDeal).
        (!isFreeAgent(p, next) || (!!contractPolicy() && !overseasFaEligible(p))),
    )
    .sort((a, b) => b.scouting.current - a.scouting.current);
}

/** 2.0.78: how likely he is to want the majors, and his (AI) club to let him go — more, the better he is. */
const over = (p: Player) => Math.max(0, p.scouting.current - POSTING.minGrade);
export const postingWants = (p: Player) => Math.min(POSTING.wantsMax, POSTING.wants + over(p) * POSTING.wantsPerGrade);
export const postingAllows = (p: Player) => Math.min(POSTING.allowsMax, POSTING.aiAllows + over(p) * POSTING.allowsPerGrade);

/** What the major leagues make of him: a guaranteed deal, or no taker. */
export function mlbMarket(p: Player, next: number, r: () => number): { years: number; total: number } | null {
  if (!leagueFeatures().overseasMoves || !overseasDestinationAllowed('mlb')) return null;
  const g = p.scouting.current;
  const age = ageIn(p, next);
  const chance = Math.max(0.05, Math.min(0.95, POSTING.baseChance + (g - POSTING.minGrade) * POSTING.chancePerGrade - Math.max(0, age - 28) * POSTING.agePenalty));
  if (r() > chance) return null;
  const aav = POSTING.aavAt60 * Math.exp((g - 60) * POSTING.aavGrowth) * (age >= 30 ? 0.8 : 1) * (0.85 + r() * 0.3);
  const years = Math.max(1, (g >= 68 ? 6 : g >= 63 ? 4 : 2) - (age >= 30 ? 1 : 0));
  return { years, total: Math.round((aav * years) / 250_000) * 250_000 };
}

/** 1.9.3: what NPB makes of him: a guaranteed deal (smaller and shorter than the majors'), or no taker. */
export function npbMarket(p: Player, next: number, r: () => number, minGrade: number, chance: number): { years: number; total: number } | null {
  if (!leagueFeatures().overseasMoves || !overseasDestinationAllowed('npb')) return null;
  const g = p.scouting.current;
  if (g < minGrade || r() > chance) return null;
  const age = ageIn(p, next);
  const aav = NPB_MOVE.aavAt60 * Math.exp((g - 60) * NPB_MOVE.aavGrowth) * (age >= 32 ? 0.85 : 1) * (0.85 + r() * 0.3);
  const years = g >= 66 && age <= 31 ? 3 : 2;
  return { years, total: Math.round((aav * years) / 100_000) * 100_000 };
}

/** Posts `id` for his club; he signs abroad or stays. The club receives the fee in 만 원. */
export function post(s: LeagueState, id: PlayerId, next: number): PostingResult {
  if (!leagueFeatures().overseasMoves || !rules().posting) throw new Error('Overseas moves are disabled for this league');
  if (postingMarketPolicy()) {
    const window = openProfilePosting(s, id, next);
    // The date's administrative tick may have happened before the user approved this request.
    settleProfilePostings(s, profileCalendarDate(s), mlbMarket, postingFee);
    const result = window.result;
    return { id, teamId: window.teamId, deal: result?.kind === 'major' ? { years: result.years, total: result.total, fee: result.fee } : null,
      ...(window.status === 'open' || window.status === 'scheduled' ? { pending: { openedOn: window.openedOn, deadline: window.deadline, ...(window.status === 'scheduled' ? { scheduled: true } : {}) } } : {}),
      ...(result?.kind === 'minor' ? { minorDeal: { bonusUSD: result.receipt.bonusUSD, feeUSD: result.receipt.releaseFeeUSD, clubId: result.receipt.clubId, signedOn: result.receipt.signedOn } } : {}) };
  }
  const p = s.players[id]!;
  const teamId = p.teamId!;
  const market = mlbMarket(p, next, rng(`${s.seed}|posting|${next}|${id}`));
  // One try: a player who comes back unsigned waits for free agency.
  p.service.postedIn = next - 1;
  const short = s.teams.find((t) => t.id === teamId)?.short ?? teamId;
  // 1.9.3: passed over by the majors, he may still go to Japan.
  const npb = !market ? npbMarket(p, next, rng(`${s.seed}|posting-npb|${next}|${id}`), NPB_MOVE.postMinGrade, NPB_MOVE.postChance) : null;
  if (!market && npb) {
    const fee = Math.round(npb.total * NPB_MOVE.fee);
    logTransaction(s, __i18n_k("league.posting.text.3f703f1c", { short, name: p.name, years: npb.years, usd: usd(npb.total), usd2: usd(fee) }), [p.id]);
    moveNews(s, { type: 'posting', teamId, id, deal: { ...npb, fee }, npb: true }, `${next - 1}-11-10`);
    postingAlert(s, p, teamId, next - 1, { years: npb.years, total: usd(npb.total), fee: usd(fee) }, true);
    const u = s.user;
    if (u && teamId === u.teamId) {
      milestone(s, next - 1, __i18n_k("league.posting.text.9160c125", { name: p.name, years: npb.years, usd: usd(npb.total) }));
      const won = storedFromUsd(fee);
      u.fund += won;
      u.ledger.push({ year: next - 1, label: __i18n_k("league.posting.post.label.250352bd", { name: p.name }), amount: won });
    }
    leaveLeague(s, p, 'overseas');
    joinNpb(p, next - 1, npb);
    return { id, teamId, deal: { ...npb, fee } };
  }
  if (!market) {
    logTransaction(s, __i18n_k("league.posting.post.f6795404", { short: short, name: iga(p.name) }), [p.id]);
    moveNews(s, { type: 'posting', teamId, id, deal: null }, `${next - 1}-11-10`);
    postingAlert(s, p, teamId, next - 1, null);
    return { id, teamId, deal: null };
  }
  const fee = postingFee(market.total);
  logTransaction(s, __i18n_k("league.posting.post.c30adfd5", { short: short, name: p.name, years: market.years, usd: usd(market.total), usd2: usd(fee) }), [p.id]);
  moveNews(s, { type: 'posting', teamId, id, deal: { ...market, fee } }, `${next - 1}-11-10`);
  postingAlert(s, p, teamId, next - 1, { years: market.years, total: usd(market.total), fee: usd(fee) });
  const u = s.user;
  if (u && teamId === u.teamId) {
    unlock(s, 'posting', next - 1, p.name);
    milestone(s, next - 1, __i18n_k("league.posting.post.24ee77da", { name: p.name, years: market.years, usd: usd(market.total) }));
    const won = storedFromUsd(fee);
    u.fund += won;
    u.ledger.push({ year: next - 1, label: __i18n_k("league.posting.post.label.250352bd", { name: p.name }), amount: won });
  }
  leaveLeague(s, p, 'overseas');
  joinMlb(p, next - 1, market);
  return { id, teamId, deal: { ...market, fee } };
}

/** AI clubs: each lets its most wanted candidate go, most of the time. */
/** 2.0.24 (the user's request): how many players a club may post in a winter — the KBO's one unless the game says
    more (settings). */
export const postingMax = (s: Pick<LeagueState, 'postingMax'>) => rules().posting ? (s.postingMax ?? P().perClubPerWinter) : 0;

export function runAiPosting(s: LeagueState, next: number) {
  if (!rules().posting || !leagueFeatures().overseasMoves) return;
  const r = rng(`${s.seed}|posting-ai|${next}`);
  for (const t of s.teams) {
    if (!s.rosters[t.id] || t.id === s.user?.teamId) continue;
    for (const p of postingCandidates(s, t.id, next).slice(0, postingMax(s))) if (r() < postingAllows(p)) post(s, p.id, next);
  }
}

/** A line for the user's log about how the posting went. */
export function postingNote(s: LeagueState, res: PostingResult, name: string) {
  if (res.pending) return postingMarketText(res.pending.scheduled ? 'scheduled' : 'opened', { name, opening: res.pending.openedOn, deadline: res.pending.deadline });
  if (res.minorDeal) return postingMarketText('minor', { name, club: res.minorDeal.clubId, bonus: res.minorDeal.bonusUSD, fee: res.minorDeal.feeUSD });
  return res.deal
    ? __i18n_k("league.posting.postingNote.febb2441", { name: name, years: res.deal.years, usd: usd(res.deal.total), usd2: usd(res.deal.fee) })
    : __i18n_k("league.posting.postingNote.52f64213", { name: eulreul(name) });
}

/** Actual Nov 1 administration, including simulated history. No old year is backfilled. */
export function registerProfilePostingCandidates(s: LeagueState, date: string): void {
  const policy = postingMarketPolicy();
  if (!policy || date.slice(5) !== policy.international.registrationDeadline) return;
  const year = Number(date.slice(0, 4)), state = profilePostingState(s);
  const ids = new Set(s.teams.flatMap((team) => postingCandidates(s, team.id, year + 1).map((p) => p.id)));
  for (const window of state.windows) if (window.status === 'scheduled' || window.status === 'open') ids.add(window.playerId);
  for (const id of ids) {
    const p = s.players[id];
    if (!p || p.status !== 'active' || !p.teamId) continue;
    if (state.registrations.some((row) => row.playerId === p.id && row.period === year + 1)) continue;
    registerProfileInternational(s, { playerId: p.id, period: year + 1, registeredOn: date, evidence: 'simulated-administration' });
  }
}
/** Shared daily calendar hook; KBO has no policy and performs no work or random draws. */
export function processProfilePostings(s: LeagueState, date: string): void {
  if (!postingMarketPolicy()) return;
  registerProfilePostingCandidates(s, date);
  settleProfilePostings(s, date, mlbMarket, postingFee);
}
