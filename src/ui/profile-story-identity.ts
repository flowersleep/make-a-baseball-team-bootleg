import { nameLocale } from '../i18n';
/** Known NPB identities are projected before matching stored Korean templates, never after a failed match. */
import type { Locale } from '../i18n';
import biography from '../i18n/profiles/npb.json';
import { NPB_CLUBS, npbClubName } from '../rules/profiles/npb-clubs';
import { fictionalTeamView } from '../presentation/fictional-labels';
import type { LeagueState } from '../league/state';

export type StoryIdentityState = Pick<LeagueState,'league'|'teams'>;
const escape = (value:string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Only complete known fields, with optional Korean particles. Unknown/custom name substrings are untouched. */
export function profileStoryIdentities(s:StoryIdentityState, value:string, locale:Locale):string {
  if (s.league!=='npb') return value;
  const aliases=new Map<string,string>();
  for(const club of NPB_CLUBS) {
    const team=s.teams.find((row)=>row.id===club.id);if(!team)continue;
    const view=fictionalTeamView(team,locale);
    aliases.set(npbClubName(club),view.name);aliases.set(club.nickname.ko,view.short);
  }
  const bio=biography.biography;
  for(const row of [bio.high,bio.college,bio.corporate,bio.note,bio.nationality,...Object.values(bio.pathway),...Object.values(bio.qualification)]) aliases.set(row.ko,row[nameLocale(locale)]);
  for(const club of biography.clubs)for(const kind of ['high','college','corporate'] as const)
    aliases.set(`${club.city.ko} ${bio[kind].ko}`,`${club.city[nameLocale(locale)]}${locale==='ja'?'':' '}${bio[kind][nameLocale(locale)]}`);
  const sources=[...aliases.keys()].filter((key)=>aliases.get(key)!==key).sort((a,b)=>b.length-a.length);
  if(!sources.length)return value;
  const suffix=/(?=(?:[은는이가을를의와과]|으로|로|에서|에|전(?:에서|의|은|이|을|에)?)(?:$|[^가-힣A-Za-z0-9])|$|[^가-힣A-Za-z0-9])/.source;
  const prefix=/(?<![가-힣A-Za-z0-9])/.source;
  const pattern=new RegExp(`${prefix}(?:${sources.map(escape).join('|')})${suffix}`,'g');
  return value.replace(pattern,(source)=>aliases.get(source)!);
}
