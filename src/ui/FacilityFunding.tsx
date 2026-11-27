/* The facility card's league comparison and the four ways to pay for the work (facility-funding.ts). */
import { useState } from 'preact/hooks';
import { displayText, t } from '../i18n';
import type { Action } from '../league/actions';
import type { FacilityKind, LeagueState } from '../league/state';
import { fundingOptions, leagueFacilityLevels, type FacilityFunding as Way } from '../league/facility-funding';
import { money } from './format';

const text = (key: string, vars?: Record<string, string | number>) => t(`port.content.${key}` as Parameters<typeof t>[0], vars as never);

export function FacilityCompare({ league, kind, level, maxLevel }: { league: LeagueState; kind: FacilityKind; level: number; maxLevel: number }) {
  const rows = leagueFacilityLevels(league, kind, maxLevel, level);
  const rankOf = (lv: number) => 1 + rows.filter(r => r.teamId !== league.user!.teamId && r.level > lv).length;
  const mine = rows.findIndex(r => r.teamId === league.user!.teamId);
  const shown = rows.filter((_, i) => i < 3 || i === mine || i === rows.length - 1);
  const name = (id: string) => displayText(league.teams.find(c => c.id === id)?.name ?? id);
  return <div class="facility-compare">
    <h4>{text('compare.heading', { count: rows.length })}</h4>
    <ul>
      {shown.map(r => <li class={r.teamId === league.user!.teamId ? 'mine' : ''}>
        <span>{r.teamId === league.user!.teamId ? text('compare.you') : name(r.teamId)}</span>
        <span class="bar"><i style={{ width: `${maxLevel ? (r.level / maxLevel) * 100 : 0}%` }} /></span>
        <span class="lv">{r.level ? text('campus.level', { level: r.level }) : text('compare.none')}</span>
      </li>)}
    </ul>
    <p>{text('compare.rank', { rank: rankOf(level) })}{level < maxLevel && <> {text('compare.next', { rank: rankOf(level + 1) })}</>}</p>
    <p class="muted small">{text('compare.estimate')}</p>
  </div>;
}

export function FacilityFundingPicker({ league, kind, cost, disabled, act }: { league: LeagueState; kind: FacilityKind; cost: number; disabled: boolean; act: (a: Action) => void }) {
  const options = fundingOptions(league, cost);
  const [way, setWay] = useState<Way>('fund');
  const chosen = options.find(o => o.id === way && !o.closed) ? way : 'fund';
  return <fieldset class="facility-funding" disabled={disabled}>
    <legend>{text('funding.heading')}</legend>
    <p class="muted small">{text('funding.note')}</p>
    {options.map(o => <label class={o.closed ? 'closed' : ''}>
      <input type="radio" name={`funding-${kind}`} checked={chosen === o.id} disabled={!!o.closed} onChange={() => setWay(o.id)} />
      <span><strong>{text(`funding.${o.id}`)}</strong><small>{text(`funding.${o.id}.note`)}</small>
        {o.closed && <small class="warn">{text(`funding.closed.${o.closed}`)}</small>}</span>
      <span class="facility-funding-meta"><small>{o.clubCost ? text('funding.clubCost', { money: money(o.clubCost) }) : text('funding.noClubCost')}</small>
        <small>{o.chance >= 1 ? text('funding.sure') : text('funding.chance', { pct: Math.round(o.chance * 100) })}</small></span>
    </label>)}
    <button type="button" class="primary" onClick={() => act({ kind: 'facility', facility: kind, funding: chosen })}>{text('funding.start')}</button>
  </fieldset>;
}
