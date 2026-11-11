import { nameLocale } from '../i18n';
/** UI-only event projections. Exact event identity and saved context gate every replacement. */
import resource from '../i18n/profiles/npb-founding-events.json';
import { getDisplayLocale as getLocale, k, type Locale } from '../i18n';
import { messageFor } from '../i18n/runtime';
import { fictionalTeamView, fictionalText } from '../presentation/fictional-labels';
import { profileOf } from '../rules/profile';
import { competitionLeagueLabel } from '../league/profile-competition-view';
import { profileYearDates } from '../league/profile-calendar';
import type { Alert } from '../league/alerts';
import type { NewsItem } from '../league/news';
import type { LeagueState, UserClub } from '../league/state';

export type FoundingEventState = Pick<LeagueState, 'league' | 'teams' | 'twelve' | 'profileAssignments'>;

const text = (key: keyof typeof resource, values: Record<string,string|number>, locale: Locale) =>
  resource[key][locale].replace(/\{(\w+)\}/g, (token,name:string) => String(values[name] ?? token));

function foundingContext(s: FoundingEventState, locale: Locale) {
  if (s.league !== 'npb' || !s.twelve) return null;
  const profile=profileOf(s.league), policy=profile.founding, calendar=profile.calendar, tw=s.twelve;
  if (!policy?.simultaneousCompanion || !calendar) return null;
  const team=s.teams.find((club)=>club.id===tw.teamId), assignment=s.profileAssignments?.leagues[tw.teamId];
  if (!team || !assignment || !policy.leagues.includes(assignment)) return null;
  const shown=fictionalTeamView(team,locale);
  const league=fictionalText(messageFor(locale,profile.terms.league) ?? k(profile.terms.league),locale);
  const values={name:shown.name,city:shown.region,owner:shown.parent.name,stadium:shown.stadium.name,
    seats:shown.stadium.capacity.toLocaleString(locale),league,firstTeam:tw.firstTeam,farmYear:tw.founded+1,
    leagues:policy.leagues.map((id,index)=>competitionLeagueLabel(id,index,locale)).join(' · '),
    assigned:competitionLeagueLabel(assignment,policy.leagues.indexOf(assignment),locale),
    date:profileYearDates(tw.founded,calendar).reservePublishedOn,rounds:policy.distribution.rounds,
    clubs:Object.keys(policy.baseLeagues).length,perClub:policy.distribution.perClubPerRound,
    protected:profile.expansion.specialDraft.protected};
  const lines=[text('details',values,locale),text(tw.firstTeam>tw.founded+1?'preparation':'immediate',values,locale),
    text('assignment',values,locale),text('distribution',values,locale),text('protection',values,locale)];
  return {year:tw.founded,date:`${tw.founded}-07-01`,firstTeam:tw.firstTeam,values,title:text('title',values,locale),lines};
}

export function profileFoundingAlertView(s: FoundingEventState, alert: Alert, locale: Locale=getLocale()): Alert {
  if (!s.twelve || alert.id!==`rival-founded-${s.twelve.founded}` || alert.kind!=='season') return alert;
  const ctx=foundingContext(s,locale);
  if (!ctx || alert.id!==`rival-founded-${ctx.year}` || alert.date!==ctx.date || alert.kind!=='season') return alert;
  return {...alert,title:ctx.title,lines:ctx.lines};
}

export function profileFoundingNewsView(s: FoundingEventState, item: NewsItem, locale: Locale=getLocale()): NewsItem {
  if (!s.twelve || item.kind!=='season' || item.date!==`${s.twelve.founded}-07-01`) return item;
  const ctx=foundingContext(s,locale);
  if (!ctx || item.kind!=='season' || item.date!==ctx.date || !item.mine || item.facts.firstTeam!==ctx.firstTeam
    || typeof item.facts.club!=='string' || typeof item.facts.city!=='string'
    || item.title!==k('league.rival.foundRival.title.ef34c9f3',{name:item.facts.club})) return item;
  return {...item,title:ctx.title,body:ctx.lines.join('\n')};
}

type TimelineEvent = NonNullable<UserClub['timeline']>[number];
export function profileFoundingTimelineView(s: FoundingEventState, event: TimelineEvent, locale: Locale=getLocale()): TimelineEvent {
  if (!s.twelve || event.key!=='rivalFounded' || event.year!==s.twelve.founded) return event;
  const ctx=foundingContext(s,locale);
  return ctx && event.key==='rivalFounded' && event.year===ctx.year ? {...event,text:text('timeline',ctx.values,locale)} : event;
}
