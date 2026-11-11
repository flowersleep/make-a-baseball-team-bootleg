import { render } from 'preact';
import { useState } from 'preact/hooks';
import { applyLocale } from '../../../src/i18n/runtime';
import type { Locale } from '../../../src/i18n';
import { registerProfileForTest } from '../../../src/rules/profile';
import { MLB_PROFILE } from '../../../src/rules/profiles/mlb';
import { NPB_PROFILE } from '../../../src/rules/profiles/npb';
import { setEra } from '../../../src/league/era';
import { profileBoardDecision, setProfileBoardOn, setProfileRule } from '../../../src/league/profile-board-meeting';
import { installProfileBoard } from '../../../src/league/profile-board-state';
import { ProfileBoardBody, ProfileBoardOptions } from '../../../src/ui/ProfileBoard';
import { Decision } from '../../../src/ui/Decision';
import { buildNpbProfileFixture } from '../../fixtures/npb-profile-fixture';
import type { LeagueState } from '../../../src/league/state';
import '../../../src/ui/styles.css';
import '../../../src/ui/next.css';
import '../../../src/presentation/fonts.css';

registerProfileForTest(MLB_PROFILE); registerProfileForTest(NPB_PROFILE);
function Panel({ league: s, mode }: { league: LeagueState; mode: string }) {
  const [choices, choose] = useState<Record<string, string>>({}), [, redraw] = useState(0);
  if (mode.startsWith('draft-')) return <Decision league={s} onSubmit={() => {}} onPlayer={() => {}} />;
  if (mode === 'settings') return <ProfileBoardOptions league={s} busy={false} onAct={action => {
    if (action.kind === 'board') setProfileBoardOn(s, action.on);
    if (action.kind === 'profileRule') setProfileRule(s, action.item, action.value);
    redraw(n => n + 1);
  }} />;
  const d = profileBoardDecision(s, s.year)!;
  const npb = s.league === 'npb', item = npb ? 'centralDH' : 'faSeasons';
  const ids = s.teams.filter(t => !npb || NPB_PROFILE.founding!.baseLeagues[t.id] === 'central').map(t => t.id);
  d.motions = [{ item, now: npb ? 0 : 6, value: npb ? 1 : 5, by: null, push: .4 }];
  d.expected = [Object.fromEntries(ids.map(id => [id, 'yes']))]; d.needs = [Math.ceil(ids.length * .75)]; d.sides = [npb ? 'central' : null];
  return <ProfileBoardBody league={s} decision={d} choices={choices} choose={(key, value) => choose(old => ({ ...old, [key]: value }))} />;
}
declare global { interface Window { renderBoard: (league: 'npb' | 'mlb', locale: Locale, mode: string) => void } }
window.renderBoard = (league, locale, mode) => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = league; s.year = league === 'npb' ? 2025 : 2026;
  if (league === 'mlb') { s.teams = MLB_PROFILE.clubs(); s.players = {}; }
  s.teams.forEach((t, n) => { t.name = `City ${n + 1} Club`; t.short = `Club ${n + 1}`; });
  s.rosters = Object.fromEntries(s.teams.map(t => [t.id, { active: [], futures: [], third: [] }]));
  s.user = { teamId: s.teams[0]!.id, firstTeamYear: s.year } as LeagueState['user'];
  s.offseason = { year: s.year, step: 0, draft: null, released: [], done: [] };
  if (mode.startsWith('draft-')) {
    const label = mode === 'draft-cb-a' ? 'CB-A' : mode === 'draft-cb-b' ? 'CB-B' : 'PPI';
    s.offseason.draft = { year: s.year, pool: [], slots: [], next: 0, developmentDone: false };
    s.pending = { kind: 'draftPick', label, overall: 33 };
  }
  installProfileBoard(s, { on: mode !== 'settings', since: s.year, changes: [], log: [] });
  setEra(s); applyLocale(locale, false);
  render(<main class="page" style={{ padding: '20px', maxWidth: '1240px' }}><Panel key={`${league}-${locale}-${mode}`} league={s} mode={mode} /></main>, document.getElementById('app')!);
};
