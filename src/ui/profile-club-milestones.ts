import { getDisplayLocale as getLocale, t } from '../i18n';
import labels from '../i18n/profiles/npb-club-milestones.json';
import { startYear } from '../league/era';
import { profileYearDates } from '../league/profile-calendar';
import type { LeagueState } from '../league/state';
import { leagueProfile } from '../rules/profile';

export interface ClubMilestone { year: number; label: string }

/** Display the saved founding/distribution calendar; legacy milestones remain with their original callers. */
export function profileClubMilestones(s: LeagueState): ClubMilestone[] | null {
  const profile = leagueProfile(), user = s.user;
  if (profile.id !== 'npb' || !profile.founding || !profile.calendar || !user) return null;
  const founded = s.teams.find((team) => team.id === user.teamId)?.founded ?? startYear();
  const distributionYear = s.profileDistribution?.newcomers.includes(user.teamId) ? s.profileDistribution.year : founded;
  const date = profileYearDates(distributionYear, profile.calendar).reservePublishedOn;
  return [
    { year: founded, label: t('ui.myClub.steps.label.bc754946') },
    { year: founded, label: t('ui.myClub.steps.label.f4703124') },
    { year: distributionYear, label: labels.distribution[getLocale()].replace('{date}', date) },
    ...(user.firstTeamYear === founded + 2 ? [{ year: founded + 1, label: t(profile.terms.farm) }] : []),
    { year: user.firstTeamYear, label: t('ui.myClub.steps.label.48bea069') },
  ];
}
