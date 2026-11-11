import {validLeagueScenario} from '../content/scenarios/validate';
import {validPolicies} from '../league/club-policy-effects';
import {validMuseum} from '../league/club-museum';
import {validClubEvents} from '../league/club-events';
import {validReel} from '../league/club-reel';
import {validMentors} from '../league/club-relations';
import {validDeadline} from '../league/club-deadline';
import {validStanding} from '../league/club-standing';
import {validJobBook} from '../league/club-jobs';
import {validManagedClubs} from '../league/club-takeover';
import { validClubCity } from '../league/club-city';
import { validInvestments,validInvestmentSettlements } from '../league/club-investments';
import { validClubInsurance } from '../league/club-insurance';
import { validObservationRecord } from '../league/club-observation-archive';
import { validEquipment } from '../league/club-equipment';
import { validCampus } from '../content/campus/validate';
import { leagueSaveProblem } from './profile';
import { k as __i18n_k } from '../i18n/index';
/* What a league state needs before the screen can show it (1.4.1, from the 1.4 review): a save can be a well-formed
   file and still miss the league inside it (cut short, edited by hand, written by a broken build). Checked on every
   read — the autosave, a backup, a file — so a bad one is refused with a reason instead of breaking the page. */
import type { LeagueState } from '../league/state';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const PHASES = new Set(['regular', 'postseason', 'offseason']);

/** Why this cannot be played, or null when it can. */
export function stateProblem(raw: unknown): string | null {
  if (!isObj(raw)) return __i18n_k("save.check.stateProblem.9d5d2f50");
  const profileProblem = leagueSaveProblem(raw);
  if (profileProblem) return profileProblem.message;
  const s = raw as Partial<LeagueState> & Record<string, unknown>;
  if (typeof s.seed !== 'string' || !s.seed) return __i18n_k("save.check.stateProblem.fe6731a4");
  if (!Number.isInteger(s.year)) return __i18n_k("save.check.stateProblem.7de6b214");
  if (!PHASES.has(String(s.phase))) return __i18n_k("save.check.stateProblem.9372592f");
  if (!Array.isArray(s.teams) || !s.teams.length || !s.teams.every((t) => isObj(t) && typeof t.id === 'string')) return __i18n_k("save.check.stateProblem.e5935da1");
  if (!isObj(s.players)) return __i18n_k("save.check.stateProblem.76a2ab8f");
  if (!isObj(s.rosters)) return __i18n_k("save.check.stateProblem.82b2a30f");
  for (const key of ['lines', 'arms', 'injuries'] as const) if (!isObj(s[key])) return __i18n_k("save.check.stateProblem.aeeeae2b", { key: key });
  for (const key of ['schedule', 'scores', 'history', 'postseason'] as const) if (!Array.isArray(s[key])) return __i18n_k("save.check.stateProblem.aeeeae2b", { key: key });
  if (!Number.isInteger(s.next)) return __i18n_k("save.check.stateProblem.9e22b910");
  const players = s.players as Record<string, unknown>;
  for (const t of s.teams) {
    const r = (s.rosters as Record<string, unknown>)[t.id];
    if (r === undefined) continue; // a club still being founded has no roster yet
    if (!isObj(r) || !['active', 'futures', 'third'].every((k) => Array.isArray(r[k]))) return __i18n_k("save.check.stateProblem.298586fb", { id: t.id });
    for (const k of ['active', 'futures', 'third'] as const) for (const id of r[k] as unknown[]) if (typeof id !== 'string' || !isObj(players[id])) return __i18n_k("save.check.stateProblem.9b0b8b65", { id: t.id });
  }
  if (s.user !== null) {
    if (!isObj(s.user) || typeof s.user.teamId !== 'string') return __i18n_k("save.check.stateProblem.51e45469");
    if (!s.teams.some((t) => t.id === s.user!.teamId)) return __i18n_k("save.check.stateProblem.98b05232");
    if(s.user.takeoverPayrollBase!==undefined&&(!Number.isFinite(s.user.takeoverPayrollBase)||s.user.takeoverPayrollBase<0)||!validStanding(s.user)||!validJobBook(s.user.jobOffers,s.teams)||s.user.managementSince!==undefined&&(!Number.isInteger(s.user.managementSince)||s.user.managementSince<1800||s.user.managementSince>9999))return __i18n_k('port.content.jobs.invalidSave');
    if(!validPolicies(s.user.policies)||!validMuseum(s.user.museum)||!validClubEvents(s.user.clubEvents)||!validReel(s.user.reel)||!validReel(s.user.reelWork)||!validDeadline(s.user.deadline)||s.user.policySwapYear!==undefined&&!Number.isInteger(s.user.policySwapYear))return __i18n_k('port.content.operations.invalidSave');
    if(!validLeagueScenario(s.user.leagueScenario))return __i18n_k('port.content.scenario.invalidSave');
    if (!validCampus(s.user.campus)) return __i18n_k('port.content.campus.invalidSave');
    if (!validClubCity(s.user.city)) return __i18n_k('port.content.city.ui.invalidSave');
    if (!validInvestments(s.user.investments)||!validClubInsurance(s.user.investmentInsurance)||!validInvestmentSettlements(s.user.investmentSettlements)) return __i18n_k('port.content.invest.ui.invalidSave');
    if (!validEquipment(s.user.equipment)) return __i18n_k('port.content.equipment.ui.invalidSave');
    if (!Array.isArray(s.user.ledger) || !isObj(s.user.settings)) return __i18n_k("save.check.stateProblem.51e45469");
  }
  if(!validMentors(s.mentors))return __i18n_k('port.content.operations.invalidSave');
  if(!validManagedClubs(s.managedClubs,s.teams))return __i18n_k('port.content.jobs.invalidSave');
  for(const collection of [s.lines,s.postLines,s.futures?.lines,s.exhibition?.lines])if(collection)for(const line of Object.values(collection)){
    if(isObj(line)&&!validObservationRecord(line.observed))return __i18n_k('port.content.measured.invalidSave');
  }
  for(const p of Object.values(players))if(isObj(p))for(const rows of [p.career,p.post])if(Array.isArray(rows))for(const row of rows){
    if(isObj(row)&&!validObservationRecord(row.observed))return __i18n_k('port.content.measured.invalidSave');
  }
  if (s.pending !== null && (!isObj(s.pending) || typeof s.pending.kind !== 'string')) return __i18n_k("save.check.stateProblem.b670d20d");
  if (s.offseason !== null && s.offseason !== undefined && !isObj(s.offseason)) return __i18n_k("save.check.stateProblem.41045df0");
  return null;
}
