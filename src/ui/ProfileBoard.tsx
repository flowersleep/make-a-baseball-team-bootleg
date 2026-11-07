import { t } from '../i18n';
import { descKey, type BoardLeague, type BoardSide } from '../content/board/agenda';
import { profileBoardCatalogue } from '../rules/profile-board';
import { profileBoardItems, profileBoardLine, profileBoardName, profileCurrentBoardValue, profileMotionText } from '../league/profile-board-meeting';
import { profileBoardState, type ProfileBoardDecision } from '../league/profile-board-state';
import type { BoardVote } from '../league/board';
import type { LeagueState } from '../league/state';
import type { Action } from '../league/actions';

const sideLabel = (side: BoardSide) => t('port.board.sideName', { number: side === 'NL' || side === 'pacific' ? 2 : 1 });
const voteLabels = (): [BoardVote, string][] => [['yes', t('ui.decision.text.a479b08f')], ['no', t('ui.decision.text.231ed254')], ['abstain', t('ui.decision.text.ddec7914')]];

/** The same sections, choices and vote list as the original board screen. */
export function ProfileBoardBody({ league, decision: d, choices, choose }: {
  league: LeagueState; decision: ProfileBoardDecision; choices: Record<string, string>; choose: (key: string, value: string) => void;
}) {
  const me = league.user!.teamId, items = profileBoardItems(league, d.year + 1, true), votes = voteLabels();
  const name = (id: string) => league.teams.find(team => team.id === id)?.short ?? id;
  return <>
    {d.motions.map((m, index) => {
      const item = items.find(i => i.id === m.item)!, expected = d.expected[index]!;
      const selected = choices[`m${index}`] ?? expected[me] ?? 'abstain';
      return <section class="board-motion" key={index}>
        <h3>{profileMotionText(d.league, m)}</h3>
        <p class="muted small">{t(descKey(item), item.side ? { league: sideLabel(item.side) } : {})}</p>
        {item.cba && <p class="small"><strong>{t('port.content.lboard.ui.bargaining')}</strong> — {t('port.content.lboard.ui.bargainingNote', { year: d.year })}</p>}
        {item.side && <p class="small">{t('port.content.lboard.ui.sideOnly', { league: sideLabel(item.side) })}</p>}
        <p class="muted small">{t('port.content.lboard.ui.needed', { voters: Object.keys(expected).length, needed: d.needs[index]! })}</p>
        <ul class="board-votes">{Object.entries(expected).filter(([id]) => id !== me).map(([id, v]) =>
          <li key={id} class={`vote-${v}`}>{name(id)} {votes.find(pair => pair[0] === v)![1]}</li>)}</ul>
        {me in expected && <div class="choice-grid" role="radiogroup" aria-label={t('ui.decision.text.8024471c')}>
          {votes.map(([value, label]) => <button key={value} type="button" class="choice" role="radio" aria-checked={selected === value}
            aria-pressed={selected === value} onClick={() => choose(`m${index}`, value)}><strong>{label}</strong></button>)}
        </div>}
      </section>;
    })}
    <section class="board-motion">
      <h3>{t('ui.decision.text.c4c5d585')}</h3>
      <p class="muted small">{t('ui.decision.text.a386a544')}</p>
      <select style={{ width: '100%', maxWidth: '100%', minWidth: 0 }} aria-label={t('ui.decision.text.c4c5d585')} value={choices.own ?? 'none'} onChange={event => choose('own', event.currentTarget.value)}>
        <option value="none">{t('ui.decision.text.ec06c2e0')}</option>
        {d.options.map((m, index) => <option key={index} value={String(index)}>{t('ui.decision.text.de226207', {
          what: profileMotionText(d.league, m), yes: d.optionYes[index]! })}</option>)}
      </select>
    </section>
  </>;
}

export function ProfileBoardOptions({ league, busy, onAct }: { league: LeagueState; busy: boolean; onAct: (action: Action) => void }) {
  const board = profileBoardState(league), on = !!board?.on, season = (league.offseason?.year ?? league.year) + 1;
  const items = profileBoardItems(league, season);
  const catalogue = profileBoardCatalogue(league.league as BoardLeague);
  const changes = board?.changes.filter(row => catalogue.some(item => item.id === row.item)) ?? [];
  const records = board?.log.filter(row => catalogue.some(item => item.id === row.item)) ?? [];
  return <>
    {league.user && <label class="check"><input type="checkbox" checked={on} disabled={busy}
      onChange={event => onAct({ kind: 'board', on: event.currentTarget.checked })} /> {t('ui.settings.text.11864af0')}</label>}
    {league.user && !on && <fieldset class="rule-editor">
      <legend>{t('ui.settings.text.4318792a')}</legend>
      <p class="muted small">{t('ui.settings.text.46bafba5', { season })}</p>
      <div class="rule-grid">{items.map(item => <label key={item.id}>{profileBoardName(item)}
        <select value={String(profileCurrentBoardValue(league, item, season))} disabled={busy}
          onChange={event => onAct({ kind: 'profileRule', item: item.id, value: Number(event.currentTarget.value) })}>
          {item.values.map(value => <option key={value} value={String(value)}>{item.values.length === 2 && item.values[0] === 0 && item.values[1] === 1
            ? t(value ? 'ui.settings.text.8f13d839' : 'ui.settings.text.66770937') : String(value)}</option>)}
        </select>
      </label>)}</div>
    </fieldset>}
    {!!changes.length && <><h3>{t('ui.settings.text.11028e1d')}</h3><ul class="small">{changes.map((change, index) =>
      <li key={index}>{t('ui.settings.text.fca7a9ea', { season: change.from, what: profileMotionText(league.league as BoardLeague,
        { ...change, now: records.find(r => r.year === change.from - 1 && r.item === change.item && r.passed)?.now ?? change.value }) })}</li>)}</ul></>}
    {records.length ? <><h3>{t('ui.settings.text.b4bf00ef')}</h3><ul class="small">{[...records].reverse().map((record, index) =>
      <li key={index}>{t('ui.settings.text.e31deb6b', { year: record.year, line: profileBoardLine(league, record) })}</li>)}</ul></> : <p class="muted small">{t('ui.settings.text.2675d8a3')}</p>}
  </>;
}
