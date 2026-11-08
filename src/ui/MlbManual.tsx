import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { leagueProfile, rules } from '../rules/profile';

/** Same help cards and search as the original game, with only the American rules. */
export function MlbManual() {
  const [query, setQuery] = useState('');
  const profile = leagueProfile(), roster = profile.majorRoster!;
  const values = { games: rules().league.gamesPerClub, reserve: roster.reserveLimit,
    active: roster.regular.active, september: roster.september.active };
  const topics = ['start', 'season', 'roster', 'contracts', 'draft', 'markets', 'finance', 'board', 'saves'] as const;
  const rows = topics.map(id => ({ id, title: t(`port.mlbManual.${id}.title`), body: t(`port.mlbManual.${id}.body`, values) }));
  const q = query.trim().toLowerCase(), shown = rows.filter(row => `${row.title} ${row.body}`.toLowerCase().includes(q));
  return <section class="settings-page manual next-manual" aria-labelledby="manual-title">
    <div class="page-head"><h2 id="manual-title">{t('ui.manual.manual.e2654ac5')}</h2>
      <p class="muted">{t('port.mlbManual.intro')}</p></div>
    <input type="search" class="manual-search" value={query} placeholder={t('ui.manual.text.de5e483c')}
      aria-label={t('ui.manual.text.de5e483c')} onInput={event => setQuery(event.currentTarget.value)} />
    {shown.length ? <div class="manual-cards">{shown.map(row => <article key={row.id} class="manual-card"><h3>{row.title}</h3><p>{row.body}</p></article>)}</div>
      : <p class="muted">{t('ui.manual.text.060a2d18')}</p>}
  </section>;
}
