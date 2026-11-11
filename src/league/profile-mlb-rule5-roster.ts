import type { PlayerId, TeamId } from '../model/types';
import type { LeagueState } from './state';

export interface ProfileMlbRule5Hold {
  from: TeamId;
  to: TeamId;
  selectedOn: string;
  originalWeekly?: number;
  trialDates?: string[];
  restrictionEndedOn?: string;
  returnNotice?: import('./profile-rule5-return').ProfileRule5ReturnNotice;
  salaryShare?: import('./profile-rule5-payroll').ProfileRule5SalaryShare;
}

/** The first season's full restriction is independent of the 90-day minimum. Injury-list
 * credit is excluded, using actual registered days on the existing annual/season lines. */
export function profileRule5RequiresActive(s: LeagueState, id: PlayerId, date: string): boolean {
  const hold = s.profileMlbRule5Holds?.[id], player = s.players[id];
  if (!hold || hold.restrictionEndedOn || !player || player.teamId !== hold.to || player.status !== 'active') return false;
  const first = Number(hold.selectedOn.slice(0, 4)) + 1, year = Number(date.slice(0, 4));
  if (year <= first) return year === first;
  const prior = player.career.filter(row => !row.level && row.year >= first && row.year < year)
    .reduce((total, row) => total + (row.registeredDays ?? row.days), 0);
  const current = s.phase === 'regular' && s.year === year ? s.lines[id]?.registeredDays ?? s.lines[id]?.days ?? 0 : 0;
  return prior + current < 90;
}

export function profileRule5ActiveIds(s: LeagueState, clubId: TeamId, date: string): PlayerId[] {
  return Object.entries(s.profileMlbRule5Holds ?? {}).filter(([id, hold]) => hold.to === clubId && profileRule5RequiresActive(s, id, date)).map(([id]) => id);
}
