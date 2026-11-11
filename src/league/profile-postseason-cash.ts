import { profileOf } from '../rules/profile';
import type { GameScore } from './standings';
import type { LeagueState, SeriesResult } from './state';
import { assertProfileCashMirror, profileNativeToCashCents, type ProfileCashPayment } from './profile-cash-book';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { syncProfileCashMirror } from './profile-cash-state';

const poolGames: Record<SeriesResult['round'], number> = { wildcard: 2, semipo: 3, po: 4, ks: 4 };

/** P15+T100 uses the approved gate split, retaining cents for both clubs. The commission and
 * players' pool are withheld from gate proceeds before a club receives any of the ticket income. */
export function recordProfilePostseasonGameCash(
  s: LeagueState, game: Pick<GameScore, 'id' | 'home' | 'away' | 'date'>,
  attendance: number, round: SeriesResult['round'], gameNumber: number,
): void {
  const cash = s.profileCash;
  if (!cash) return;
  const economy = profileOf(s.league ?? 'kbo').economy;
  if (!economy?.major || game.home === game.away ||
      !Number.isSafeInteger(attendance) || attendance < 0 ||
      !Number.isSafeInteger(gameNumber) || gameNumber < 1) throw new Error('Invalid postseason cash evidence');
  if (s.user) assertProfileCashMirror(cash.cash, s.user.teamId, s.user.fund);
  const gate = attendance * profileNativeToCashCents(economy.ticket.price);
  const commission = Math.round(gate * economy.major.postseasonLeagueShare);
  const travel = profileNativeToCashCents(economy.major.visitorTravelPerGame);
  const earlyWildCard = round === 'wildcard' && gameNumber <= 2;
  const reimbursed = earlyWildCard ? Math.min(travel, gate - commission) : 0;
  const players = gameNumber <= poolGames[round] ? Math.round((gate - reimbursed) * 0.60) : 0;
  const distributable = gate - commission - reimbursed - players;
  const homeGate = Math.floor(distributable / 2) + (game.home < game.away ? distributable % 2 : 0);
  const receipts: Array<{ key: string; category: string; toClubId?: string; fromClubId?: string; amountCents: number }> = [
    { key: 'home-gate', category: 'postseason', toClubId: game.home, amountCents: homeGate },
    { key: 'away-gate', category: 'postseason', toClubId: game.away, amountCents: distributable - homeGate },
    { key: 'concessions', category: 'postseason', toClubId: game.home, amountCents: attendance * profileNativeToCashCents(economy.concessions.operator) },
    { key: 'reimbursement', category: 'postseason', toClubId: game.away, amountCents: reimbursed },
    { key: 'home-operations', category: 'game-operations', fromClubId: game.home, amountCents: profileNativeToCashCents(economy.perHomeGame) },
    { key: 'away-travel', category: 'game-operations', fromClubId: game.away, amountCents: travel },
  ];
  for (const { key, fromClubId, toClubId, category, amountCents } of receipts) {
    if (!amountCents) continue;
    const payment: ProfileCashPayment = {
      id: `postseason:${game.id}:${key}`, basis: 'actual', kind: 'payment',
      date: game.date, accountingYear: Number(game.date.slice(0, 4)),
      category, evidenceRef: `completed-game:${game.id}`, amountCents,
      ...(fromClubId ? { fromClubId, admission: 'obligation' } : { toClubId }),
    };
    applyProfileRuntimePayment(cash, payment);
  }
  syncProfileCashMirror(s);
}
