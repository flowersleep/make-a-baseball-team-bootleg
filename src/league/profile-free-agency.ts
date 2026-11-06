import type { Player, TeamId } from '../model/types';

/** Domestic-only declared free agents remain owned until their new registration completes. */
export function profileDomesticFaReserved(p: Player, teamId?: TeamId): boolean {
  const declaration = p.service.profileFaDeclaration;
  return !!declaration?.retainedBy && p.teamId === declaration.retainedBy && (teamId === undefined || teamId === declaration.retainedBy);
}

/** Ownership is not a playable contract: an unsigned declaration never supplies next-season salary/activity. */
export function profileFaAwaitingContract(p: Player, season: number): boolean {
  return !!p.service.profileFaDeclaration && !p.contract?.salaries.some((row) => row.season === season);
}
