import { nameLocale, type NameLocale } from '../i18n';
/** Only project known structured record templates. Stored text, custom identities and RNG stay intact. */
import { getDisplayLocale as getLocale, type Locale } from '../i18n';
import postingMessages from '../i18n/profiles/posting-market.json';
import draftMessages from '../i18n/profiles/npb-draft.json';
import type { LeagueState } from '../league/state';
import type { boxView } from '../league/views';
import { fictionalTeamView, overseasClubLabel } from '../presentation/fictional-labels';
import { NPB_CLUBS, npbClubName } from '../rules/profiles/npb-clubs';
import { npbNameLabel } from '../rules/profiles/npb-names';
import { npbText, npbUi } from './profile-copy';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
type Label = Record<NameLocale, string> & Partial<Record<'es', string>>;
const postingPatterns = Object.entries(postingMessages).map(([key, row]) => {
  const fields: string[] = [];
  let cursor = 0, pattern = '^';
  for (const match of row.ko.matchAll(/\{(\w+)\}/g)) {
    pattern += escape(row.ko.slice(cursor, match.index)) + '(.+?)';
    fields.push(match[1]!); cursor = match.index! + match[0].length;
  }
  pattern += escape(row.ko.slice(cursor)) + '$';
  return { key, row, fields, regex: new RegExp(pattern) };
});
const render = (row: Label, values: Record<string, string>, locale: Locale) =>
  (locale === 'es' ? row.es ?? row.en : row[locale]).replace(/\{(\w+)\}/g, (token, key: string) => values[key] ?? token);
const playerLabel = (name: string, locale: Locale) => name.split(' ').length === 2 ? npbNameLabel(name, locale) : name;

/** A field-level identity lookup: never replace a club-like substring inside a player's/custom name. */
export function profileClubLabel(state: LeagueState, value: string, locale: Locale = getLocale()): string {
  if (!npbUi()) return value;
  const actual = state.teams.find((team) => team.name === value || team.short === value);
  if (actual) {
    const view = fictionalTeamView(actual, locale);
    return actual.name === value ? view.name : view.short;
  }
  const known = NPB_CLUBS.find((club) => npbClubName(club) === value || club.nickname.ko === value);
  const current = known && state.teams.find((team) => team.id === known.id);
  if (known && current) {
    const view = fictionalTeamView(current, locale);
    return known.nickname.ko === value ? view.short : view.name;
  }
  const abroad = state.profilePosting?.clubs.find((club) => club.names.ko === value);
  return abroad ? overseasClubLabel(abroad.id, abroad.names, abroad.legacyDisplayId, locale) : value;
}

/** Existing names inside a trade side are separated from its player list before translation. */
function tradeSide(state: LeagueState, side: string, locale: Locale): string {
  const labels = [...state.teams.flatMap((team) => [team.name, team.short]),
    ...NPB_CLUBS.flatMap((club) => [npbClubName(club), club.nickname.ko])].sort((a, b) => b.length - a.length);
  const club = labels.find((name) => side.startsWith(`${name} `));
  if (!club) return side;
  const [players = '', ...extras] = side.slice(club.length + 1).split(' + ');
  return `${profileClubLabel(state, club, locale)} ${[players.split('·').map((name) => playerLabel(name, locale)).join('·'), ...extras].join(' + ')}`;
}

export function profileTransactionText(state: LeagueState, text: string, locale: Locale = getLocale()): string {
  if (!npbUi()) return text;
  // Failed posting notices can append one of the existing legal-evidence explanations.
  for (const key of ['registration', 'closed', 'evidence'] as const) {
    const suffix = ` ${postingMessages[key].ko}`;
    if (text.endsWith(suffix)) return `${profileTransactionText(state, text.slice(0, -suffix.length), locale)} ${postingMessages[key][locale]}`;
  }
  for (const { row, fields, regex } of postingPatterns) {
    const found = regex.exec(text);
    if (!found) continue;
    const values = Object.fromEntries(fields.map((field, index) => [field, found[index + 1]!]));
    if (values.club) values.club = profileClubLabel(state, values.club, locale);
    if (values.name) values.name = playerLabel(values.name, locale);
    return render(row, values, locale);
  }
  const active = /^현역 드래프트: (.+?) → (.+?), (.+)$/.exec(text);
  if (active) return render(draftMessages.activeMove, { team: profileClubLabel(state, active[1]!, locale),
    target: profileClubLabel(state, active[2]!, locale), name: playerLabel(active[3]!, locale) }, locale);
  const trade = /^트레이드: (.+) ↔ (.+?)( \(마감 직전\))?$/.exec(text);
  if (trade) return npbText('transactionTrade', { left: tradeSide(state, trade[1]!, locale),
    right: tradeSide(state, trade[2]!, locale), deadline: trade[3] ? npbText('transactionDeadline', {}, locale) : '' }, locale);
  return text;
}

type BoxView = ReturnType<typeof boxView>;
export function profileBoxView(state: LeagueState, view: BoxView, locale: Locale = getLocale()): BoxView {
  if (!npbUi() || !view) return view;
  const side = (row: NonNullable<BoxView>['home']) => {
    const team = state.teams.find((entry) => entry.id === row.teamId);
    if (!team) return row;
    const projected = fictionalTeamView(team, locale);
    return { ...row, name: row.name === team.name ? projected.name : row.name,
      short: row.short === team.short ? projected.short : row.short };
  };
  return { ...view, home: side(view.home), away: side(view.away) };
}
