import {developmentOpen} from './features';
import {careerDevelopmentCap} from './league-scenario-effects';
import { rng } from '../draftroom';
import { getDisplayLocale as getLocale } from '../i18n';
import messages from '../i18n/profiles/npb-draft.json';
import { leagueProfile } from '../rules/profile';
import type { SimultaneousDraftPolicy } from '../rules/draft';
import type { Player, PlayerId, TeamId } from '../model/types';
import { developmentIds, registeredIds, type DraftSlot, type DraftState, type LeagueState } from './state';

export interface ProfileDraftState {
  phase: 'first' | 'regular' | 'development' | 'done';
  clubs: TeamId[];
  order: TeamId[];
  first: {
    attempt: number;
    clubs: TeamId[];
    nominations: Record<TeamId, PlayerId>;
    awarded: Record<TeamId, PlayerId>;
    draws: { attempt: number; player: PlayerId; clubs: TeamId[]; winner: TeamId }[];
  };
  passed: TeamId[];
  counted: number;
  selections: Record<TeamId, number>;
  developmentPassed: TeamId[];
  developmentOpened: boolean;
}

export const draftMessage = (key: keyof typeof messages) => messages[key][getLocale()];
export const draftPolicy = () => leagueProfile().draftPolicy;
export function npbDraftPolicy(): SimultaneousDraftPolicy | undefined {
  const policy = draftPolicy();
  return policy?.firstRound === 'simultaneous-repeat-lottery' ? policy : undefined;
}
export function requireNpbDraftPolicy(): SimultaneousDraftPolicy {
  const policy = npbDraftPolicy();
  if (!policy) throw new Error('This procedure requires a simultaneous draft policy; sequential MLB progression is not connected here');
  return policy;
}

/** Interleave each league's supplied reverse-standing order. A saved expansion side is authoritative. */
export function profileDraftSlots(s: LeagueState | null, year: number, order: TeamId[], priorityTeams: TeamId[] = []): DraftSlot[] {
  const policy = npbDraftPolicy();
  if (!policy) throw new Error('A profile draft policy is required');
  const clubs = [...new Set([...priorityTeams, ...order])];
  const side = (id: string) => policy.baseSides[id] ?? (s?.leagueSides?.sides[id] === 'dream' ? 0 : s?.leagueSides?.sides[id] === 'magic' ? 1 : undefined);
  if (clubs.some((id) => side(id) === undefined)) throw new Error('Draft clubs need explicit league assignments');
  const groups = [policy.prioritySide, 1 - policy.prioritySide].map((n) => clubs.filter((id) => side(id) === n));
  const later = Array.from({ length: Math.max(...groups.map((group) => group.length)) }, (_, i) => groups.map((group) => group[i]).filter((id): id is string => !!id)).flat();
  const priority = priorityTeams.filter((id) => clubs.includes(id));
  const firstOrder = policy.firstRoundMode === 'reverse' ? clubs : later;
  const slots: DraftSlot[] = [...priority, ...firstOrder.filter((id) => !priority.includes(id))].map((teamId) => ({ teamId, label: '1R', round: 1, ...(priority.includes(teamId) ? { priority: true } : {}) }));
  for (let round = 2; round <= policy.normalRounds; round++) for (const teamId of round % 2 === 0 ? later : [...later].reverse()) slots.push({ teamId, label: `${round}R`, round });
  return slots;
}

export function openProfileDraft(slots: DraftSlot[]): ProfileDraftState {
  const policy = requireNpbDraftPolicy();
  const firstSlots = slots.filter((slot) => slot.round === 1);
  const clubs = firstSlots.map((slot) => slot.teamId);
  const order = slots.filter((slot) => slot.round === 2).map((slot) => slot.teamId);
  if (!clubs.length || new Set(clubs).size !== clubs.length) throw new Error('Profile draft needs one first-round slot per club');
  return { phase: policy.firstRoundMode === 'reverse' ? 'regular' : 'first', clubs, order: order.length ? order : clubs, first: { attempt: 0, clubs: firstSlots.filter((slot) => !slot.priority).map((slot) => slot.teamId), nominations: {}, awarded: {}, draws: [] }, passed: [], counted: 0, selections: {}, developmentPassed: [], developmentOpened: false };
}

export function draftCountsTowardTotal(player: Player): boolean {
  const category = player.origin.draftTotalCategory;
  return !category || !npbDraftPolicy()?.exemptCategories.includes(category);
}

export function profileDraftEligible(_s: LeagueState, d: DraftState): PlayerId[] {
  const state = d.profile;
  if (!state) return d.pool;
  if (state.phase !== 'development' && state.counted >= requireNpbDraftPolicy().countedMaximum) return [];
  const awarded = new Set(Object.values(state.first.awarded));
  return d.pool.filter((id) => !awarded.has(id));
}

export function nominationPending(d: DraftState): boolean {
  const state = d.profile;
  return !!state && state.phase === 'first' && !d.slots[d.next]?.priority && state.first.clubs.some((id) => !state.first.awarded[id]);
}

export function submitProfileNomination(s: LeagueState, d: DraftState, teamId: TeamId, playerId: PlayerId): void {
  const first = d.profile!.first;
  if (!first.clubs.includes(teamId) || first.awarded[teamId] || first.nominations[teamId] || !profileDraftEligible(s, d).includes(playerId)) throw new Error(draftMessage('invalidPick'));
  first.nominations[teamId] = playerId;
}

/** Outcomes are persisted before the next user interaction. Repeated calls never redraw a resolved attempt. */
export function resolveProfileNominations(s: LeagueState, d: DraftState): boolean {
  const first = d.profile!.first;
  const unresolved = first.clubs.filter((id) => !first.awarded[id]);
  if (!unresolved.length || unresolved.some((id) => !first.nominations[id])) return false;
  const groups = new Map<PlayerId, TeamId[]>();
  for (const teamId of unresolved) {
    const id = first.nominations[teamId]!;
    if (!profileDraftEligible(s, d).includes(id)) throw new Error(draftMessage('invalidPick'));
    groups.set(id, [...(groups.get(id) ?? []), teamId]);
  }
  for (const [player, clubs] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    clubs.sort();
    const r = rng(`${s.seed}|draft-simultaneous|${d.year}|${first.attempt}|${player}|${clubs.join('|')}`);
    const winner = clubs[clubs.length === 1 ? 0 : Math.floor(r() * clubs.length)]!;
    first.awarded[winner] = player;
    first.draws.push({ attempt: first.attempt, player, clubs, winner });
  }
  first.nominations = {};
  first.attempt++;
  return true;
}

export interface ProfileDraftHandlers {
  choose: (teamId: TeamId, eligible: PlayerId[], key: string) => Player | null;
  commit: (player: Player) => void;
}

function offerDecision(s: LeagueState, d: DraftState, eligible: PlayerId[], nomination = false, development = false): 'wait' {
  s.pending = { kind: 'draftPick', overall: d.next + 1, label: d.slots[d.next]?.label ?? '1R', eligible,
    ...(nomination ? { nomination: { attempt: d.profile!.first.attempt } } : {}), ...(development ? { development: true } : {}), canPass: development || (!nomination && !d.slots[d.next]?.priority && d.slots[d.next]?.round !== 1) };
  return 'wait';
}

export function recordProfilePick(d: DraftState, player: Player): void {
  const state = d.profile;
  if (!state || d.slots[d.next]?.development) return;
  state.selections[d.slots[d.next]!.teamId] = (state.selections[d.slots[d.next]!.teamId] ?? 0) + 1;
  if (draftCountsTowardTotal(player)) state.counted++;
}

export function passProfilePick(d: DraftState): void {
  const state = d.profile;
  const slot = d.slots[d.next];
  if (!state || !slot || nominationPending(d) || (!slot.development && slot.round === 1) || slot.priority) throw new Error(draftMessage('mustPick'));
  const passed = slot.development ? state.developmentPassed : state.passed;
  if (!passed.includes(slot.teamId)) passed.push(slot.teamId);
  d.next++;
}

export function runProfileRegular(s: LeagueState, d: DraftState, handlers: ProfileDraftHandlers): 'wait' | 'done' {
  const state = d.profile!, policy = requireNpbDraftPolicy();
  if (state.phase === 'development' || state.phase === 'done') return 'done';
  while (state.phase === 'first') {
    const slot = d.slots[d.next];
    if (slot?.priority) {
      const eligible = profileDraftEligible(s, d);
      if (slot.teamId === s.user?.teamId) return offerDecision(s, d, eligible);
      const p = handlers.choose(slot.teamId, eligible, `priority|${slot.teamId}`);
      if (!p) throw new Error('No eligible first-round prospect');
      handlers.commit(p); continue;
    }
    if (nominationPending(d)) {
      const first = state.first;
      for (const teamId of first.clubs.filter((id) => !first.awarded[id] && !first.nominations[id] && id !== s.user?.teamId)) {
        const p = handlers.choose(teamId, profileDraftEligible(s, d), `nomination|${first.attempt}|${teamId}`);
        if (!p) throw new Error('No eligible first-round prospect');
        submitProfileNomination(s, d, teamId, p.id);
      }
      const user = s.user?.teamId;
      if (user && first.clubs.includes(user) && !first.awarded[user] && !first.nominations[user]) return offerDecision(s, d, profileDraftEligible(s, d), true);
      if (!resolveProfileNominations(s, d)) throw new Error('Incomplete simultaneous draft submissions');
      continue;
    }
    while (d.slots[d.next]?.round === 1) {
      const awarded = state.first.awarded[d.slots[d.next]!.teamId];
      if (!awarded || !d.pool.includes(awarded)) throw new Error('Missing first-round award');
      handlers.commit(s.players[awarded]!);
    }
    state.phase = 'regular';
  }
  while (state.phase === 'regular') {
    if (d.next >= d.slots.length) {
      const continuing = state.order.filter((id) => !state.passed.includes(id));
      if (!policy.extraRoundsAfterPass || !state.passed.length || !continuing.length || !profileDraftEligible(s, d).length) break;
      const round = Math.max(...d.slots.map((slot) => slot.round ?? 0)) + 1;
      for (const teamId of round % 2 === 0 ? continuing : [...continuing].reverse()) d.slots.push({ teamId, label: `${round}R`, round });
    }
    const slot = d.slots[d.next]!;
    if (state.passed.includes(slot.teamId)) { d.next++; continue; }
    const eligible = profileDraftEligible(s, d);
    if (!eligible.length) break;
    if (slot.teamId === s.user?.teamId) return offerDecision(s, d, eligible);
    const guaranteedPlaces = registeredIds(s, slot.teamId).length - retentionCandidates(s, slot.teamId, d.year).length;
    if (slot.round !== 1 && guaranteedPlaces + distributionPlaces(s, slot.teamId, d.year) + pendingRookiePlaces(s, slot.teamId, d.year) >= leagueProfile().rules.league.rosterLimit) { passProfilePick(d); continue; }
    const p = handlers.choose(slot.teamId, eligible, `regular|${slot.round}|${slot.teamId}`);
    if (!p) {
      if (slot.round === 1) throw new Error('No eligible first-round prospect');
      passProfilePick(d); continue;
    }
    handlers.commit(p);
  }
  d.slots = d.slots.slice(0, d.next);
  state.phase = 'development';
  return 'done';
}

export function runProfileDevelopment(s: LeagueState, d: DraftState, handlers: ProfileDraftHandlers): 'wait' | 'done' {
  const state = d.profile!, policy = requireNpbDraftPolicy();
  // The development meeting is held only when the counted regular total is below the official cap.
  if (!developmentOpen(d.year) || state.counted >= policy.countedMaximum) {
    d.slots = d.slots.slice(0, d.next);
    state.phase = 'done'; d.developmentDone = true; d.userDevelopmentDone = true;
    return 'done';
  }
  if (!state.developmentOpened) {
    state.developmentOpened = true;
    for (let round = 1; round <= policy.development.rounds; round++) for (const teamId of round % 2 ? state.order : [...state.order].reverse()) d.slots.push({ teamId, label: `D${round}R`, round, development: true });
  }
  while (d.next < d.slots.length) {
    const slot = d.slots[d.next]!;
    if (state.developmentPassed.includes(slot.teamId)) { d.next++; continue; }
    if (!d.pool.length) break;
    if (slot.teamId === s.user?.teamId) return offerDecision(s, d, d.pool, false, true);
    if (developmentIds(s, slot.teamId).length + heldDraftRights(s, slot.teamId, d.year).filter((right) => right.kind === 'development').length >= careerDevelopmentCap(s,slot.teamId,policy.development.organizationTarget)) { state.developmentPassed.push(slot.teamId); d.next++; continue; }
    const p = handlers.choose(slot.teamId, d.pool, `development|${slot.round}|${slot.teamId}`);
    if (!p) { state.developmentPassed.push(slot.teamId); d.next++; continue; }
    handlers.commit(p);
  }
  d.slots = d.slots.slice(0, d.next);
  state.phase = 'done'; d.developmentDone = true; d.userDevelopmentDone = true;
  return 'done';
}

import { distributionPlaces, pendingRookiePlaces, retentionCandidates } from './profile-organization';
import { heldDraftRights } from './profile-draft-rights';
