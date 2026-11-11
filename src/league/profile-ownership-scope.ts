import type { LeagueState } from './state';
import type { MajorOwnershipIndex } from './profile-major-ownership';

// Only a synchronous civil-day operation may reuse an ownership scan. Nothing survives
// a public action, save/load, or a player transfer; registration and injuries stay live.
const scopes = new WeakMap<LeagueState, { index?: MajorOwnershipIndex }>();

export const inMajorDayScope = (s: LeagueState): boolean => scopes.has(s);

export function withMajorOwnershipScope<T>(s: LeagueState, run: () => T): T {
  if (s.league !== 'mlb' || scopes.has(s)) return run();
  scopes.set(s, {});
  try { return run(); } finally { scopes.delete(s); }
}

export function invalidateMajorOwnership(s: LeagueState): void {
  const scope = scopes.get(s);
  if (scope) scope.index = undefined;
}

export function scopedMajorOwnership(s: LeagueState): MajorOwnershipIndex | undefined {
  const index = scopes.get(s)?.index;
  return index?.players === s.players ? index : undefined;
}

export function rememberMajorOwnership(s: LeagueState, index: MajorOwnershipIndex): void {
  const scope = scopes.get(s);
  if (scope) scope.index = index;
}
