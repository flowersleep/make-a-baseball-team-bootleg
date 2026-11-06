/** Fixture-only render entry: no profile registration or production routing hook. */
import { render } from 'preact';
import { BracketDiagram } from '../../../src/ui/Bracket';
import { StandingsTable } from '../../../src/ui/Standings';
import { applyLocale } from '../../../src/i18n/runtime';
import type { Locale } from '../../../src/i18n';
import type { LeagueState } from '../../../src/league/state';
import type { BracketView } from '../../../src/league/postseason';
import type { standingsView } from '../../../src/league/views';
import '../../../src/ui/styles.css';
import '../../../src/ui/next.css';
import '../../../src/presentation/fonts.css';

interface Fixture {
  league: LeagueState;
  locales: Record<Locale, { view: BracketView; tables: { id: string; title: string; rows: ReturnType<typeof standingsView>; cut: number }[] }>;
}
declare global { interface Window { renderCompetition: (fixture: Fixture, locale: Locale) => void } }
window.renderCompetition = (fixture, locale) => {
  applyLocale(locale, false);
  const data = fixture.locales[locale];
  render(<main class="page" style={{ padding: '20px', maxWidth: '1240px' }}>
    <BracketDiagram league={fixture.league} view={data.view} />
    {data.tables.map((table) => <StandingsTable key={table.id} title={table.title} rows={table.rows} cut={table.cut} onTeam={() => {}} />)}
  </main>, document.getElementById('app')!);
};
