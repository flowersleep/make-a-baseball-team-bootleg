import {t} from '../i18n';
import { nameLocale } from '../i18n';
import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import resource from '../i18n/profiles/mlb-selection.json';
import catalog from '../i18n/profiles/mlb-catalog.json';
import { MLB_CITY_LABELS } from '../rules/profiles/mlb-cities';
import { MLB_CLUBS, mlbClubs } from '../rules/profiles/mlb-clubs';
import type { ProfileClubAssignments } from '../rules/founding';
import { fictionalTeamView } from '../presentation/fictional-labels';

export const mlbSelectionText = (key: keyof typeof resource, values: Record<string, string> = {}, locale: Locale = getLocale()) =>
  resource[key][locale].replace(/\{(\w+)\}/g, (token, name: string) => values[name] ?? token);
export const mlbCityNote = (locale: Locale = getLocale()) => catalog.cityModelNote[locale];
export const mlbLeagueLabel = (id: string, locale: Locale = getLocale()) =>
  id === 'al' || id === 'nl' ? mlbSelectionText(id, {}, locale) : id;

/** Display the immutable result of the same resolver used by founding. No second solver or draw. */
export function alignmentPreviewRows(snapshot: ProfileClubAssignments, userName: string, locale: Locale = getLocale()) {
  const metadata = snapshot.expansion;
  if (!metadata || !snapshot.divisions) return [];
  const teamNames = new Map(mlbClubs().map((team) => [team.id, fictionalTeamView(team, locale).name]));
  for(const site of metadata.established??[])teamNames.set(site.teamId,mlbSelectionText('aiClub',{city:MLB_CITY_LABELS[site.cityId]?.name[nameLocale(locale)]??site.cityId},locale));
  teamNames.set(metadata.user.teamId, userName);
  teamNames.set(metadata.companion.teamId, mlbSelectionText('aiClub', { city: MLB_CITY_LABELS[metadata.companion.cityId]?.name[nameLocale(locale)] ?? metadata.companion.cityId }, locale));
  return [...new Set(Object.values(snapshot.divisions))].sort().map((id) => ({
    id, label: mlbSelectionText('division', {league: mlbLeagueLabel(id.split('-')[0]!, locale), number: id.split('-').at(-1)!}, locale),
    clubs: Object.entries(snapshot.divisions!).filter(([, division]) => division === id).map(([teamId]) => ({id:teamId, name:teamNames.get(teamId) ?? MLB_CLUBS.find((club) => club.id === teamId)?.city[nameLocale(locale)] ?? teamId})),
  }));
}
export function MlbAlignmentPreview({ snapshot, userName }: { snapshot: ProfileClubAssignments; userName: string }) {
  const meta = snapshot.expansion;
  if (!meta) return null;
  const locale = getLocale();
  return <fieldset class="fields" data-profile-assignment="mlb">
    <legend>{mlbSelectionText('assignment')}</legend>
    <p>{mlbSelectionText('assignmentDetail', {city:meta.user.cityId==='montreal'?t('port.content.scenario.city.montreal'):MLB_CITY_LABELS[meta.user.cityId]?.name[nameLocale(locale)] ?? meta.user.cityId,
      league:mlbLeagueLabel(meta.user.league), companion:MLB_CITY_LABELS[meta.companion.cityId]?.name[nameLocale(locale)] ?? meta.companion.cityId, otherLeague:mlbLeagueLabel(meta.companion.league)})}</p>
    <details class="wide" data-alignment-preview><summary>{t('port.content.start.alignment',{year:meta.firstTeamYear,count:Object.keys(snapshot.leagues).length})}</summary>
      <p class="muted small">{mlbSelectionText('previewNote')}</p>
      <div class="choice-grid">{alignmentPreviewRows(snapshot,userName,locale).map((row) => <section class="card" key={row.id} data-division={row.id}>
        <strong>{row.label}</strong><ul>{row.clubs.map((club) => <li key={club.id}>{club.name}</li>)}</ul>
      </section>)}</div>
    </details>
  </fieldset>;
}
