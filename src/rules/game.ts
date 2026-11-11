import { leagueProfile } from './profile';

export interface GameRuleContext {
  year: number;
  homeId: string;
  awayId: string;
  /** Actual schedule league ID, required for an expansion club with a home-league DH rule. */
  homeLeague?: string;
  phase: 'regular' | 'postseason' | 'farm' | 'exhibition';
  /** Supplied only by a fixture with an explicit shorter regulation length. */
  regulationInnings?: 7 | 9;
  /** The original calendar supplies this override for KBO historical/board rules and tiebreakers. */
  legacyMaxInnings?: number | null;
  decisive?: boolean;
}

export interface LeagueGameRules {
  threeBatterMinimum?: boolean;
  maxInnings: number | null;
  ties: boolean;
  designatedHitter: boolean;
  ghostRunner?: { from: number; base: 1 | 2 | 3; scope: 'regular' | 'all' };
}

export interface ResolvedGameRules {
  threeBatterMinimum?: boolean;
  maxInnings: number | null;
  designatedHitter: boolean;
  ghostFrom?: number;
  ghostBase?: 1 | 2 | 3;
}

/** Called with the actual home club and calendar year, so interleague games follow the home league's DH rule. */
export function gameRules(context: GameRuleContext): ResolvedGameRules {
  const regulation = context.regulationInnings ?? 9;
  if (![7, 9].includes(regulation)) throw new Error('Invalid regulation innings');
  const rule = leagueProfile().game(context);
  if (rule.maxInnings !== null && (!Number.isInteger(rule.maxInnings) || rule.maxInnings < regulation)) throw new Error('Invalid profile extra-inning limit');
  if (typeof rule.ties !== 'boolean' || typeof rule.designatedHitter !== 'boolean' || (rule.ties && rule.maxInnings === null)) throw new Error('Incomplete profile game rules');
  const ghost = rule.ghostRunner;
  if (ghost && (!Number.isInteger(ghost.from) || ghost.from < regulation + 1 || ![1, 2, 3].includes(ghost.base) || !['regular', 'all'].includes(ghost.scope))) throw new Error('Invalid profile automatic runner');
  return { maxInnings: context.decisive || !rule.ties ? null : rule.maxInnings, designatedHitter: rule.designatedHitter,
    ...(rule.threeBatterMinimum ? { threeBatterMinimum: true } : {}),
    ...(ghost && (ghost.scope === 'all' || context.phase === 'regular') ? { ghostFrom: ghost.from, ghostBase: ghost.base } : {}) };
}
