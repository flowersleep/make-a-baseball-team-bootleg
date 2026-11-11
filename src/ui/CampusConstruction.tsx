import { displayText, t } from '../i18n';
import { BUILDINGS, buildingDef, type EffectKey } from '../content/campus/catalog';
import { levelsOf } from '../content/campus/levels';
import { landQuote } from '../content/campus/land';
import type { CampusState } from '../content/campus/layout';
import { campusActionProblem, campusGoodwill, campusProblemText, campusYear, type CampusAction } from '../league/club-campus';
import type { Action } from '../league/actions';
import type { LeagueState } from '../league/state';
import { CampusGlyph } from './CampusMap';
import { money } from './format';

export interface CampusCursor { site: string; x: number; y: number; turned: boolean }

/** No mutable draft is written until the user confirms a valid action. */
export function CampusConstruction({ league, campus, selected, onSelect, cursor, onCursor, act }: {
  league: LeagueState; campus: CampusState; selected: string | null; onSelect: (id: string) => void;
  cursor: CampusCursor; onCursor: (value: CampusCursor) => void; act: (action: Action) => void;
}) {
  const def = selected ? buildingDef(selected) : null;
  const existing = campus.placements.find(p => p.building === selected);
  const levels = def ? levelsOf(def) : [], nextLevel = levels[existing?.level ?? 0];
  const site = campus.sites.find(s => s.id === cursor.site)!;
  const quote = landQuote(campus,cursor.site,cursor.x,cursor.y,campusGoodwill(league),campusYear(league));
  const button = (action: CampusAction, label: string) => {
    const problem = campusActionProblem(league,action);
    return <div><button type="button" disabled={!!problem} title={problem ? displayText(campusProblemText(problem)) : ''}
      onClick={() => act({kind:'campus',action})}>{label}</button>
      {problem && <p class="small muted">{displayText(campusProblemText(problem))}</p>}</div>;
  };
  return <section class="campus-construction">
    <h3>{t('port.content.campus.newFacilities')}</h3>
    <div class="campus-new-list">
      {BUILDINGS.filter(b => !b.legacy && b.levels[0]?.cost).map(b => <button type="button" key={b.id}
        aria-pressed={selected === b.id} onClick={() => onSelect(b.id)}><CampusGlyph id={b.id}/>{displayText(b.label)}</button>)}
    </div>
    {def && !def.legacy && levels[0]?.cost ? <div class="campus-detail">
      <h3>{displayText(def.label)}</h3>
      {existing && <p>{t('port.content.campus.level',{level:existing.level})} · {t('port.content.campus.readyYear',{year:existing.readyIn})}</p>}
      {(nextLevel ? [nextLevel] : levels.slice(-1)).map((level,i) => <div key={i}>
        <dl class="campus-costs"><div><dt>{t('ui.office.facilities.47546b51')}</dt><dd>{money(level.cost)}</dd></div>
          <div><dt>{t('ui.office.facilities.e5e81174')}</dt><dd>{money(level.upkeep)}</dd></div>
          <div><dt>{t('port.content.campus.duration')}</dt><dd>{t('port.content.campus.seasons',{count:level.build})}</dd></div></dl>
        <ul>{Object.entries(level.effects).map(([key,value]) => <li key={key}>
          {t(`port.content.effect.${key as EffectKey}`)}: {['analysts','fanInterest','mediaReputation','newPitch.success'].includes(key) ? value : `${Math.round(value!*100)}%`}
        </li>)}</ul>
      </div>)}
      {existing && nextLevel && button({op:'upgrade',building:def.id},t('port.content.campus.upgrade'))}
    </div> : null}
    <fieldset class="campus-plot-form">
      <legend>{t('port.content.campus.plot')}</legend>
      <p class="muted small">{t('port.content.campus.plotHint')}</p>
      <div class="campus-toolbar">
        <label>{t('port.content.campus.site')}<select value={cursor.site} onChange={e => onCursor({...cursor,site:e.currentTarget.value,x:0,y:0})}>
          {campus.sites.map(s => <option key={s.id} value={s.id}>{t(s.kind==='stadium'?'port.content.campus.stadiumSite':'port.content.campus.farmSite')}</option>)}
        </select></label>
        <label>{t('port.content.campus.column')}<input type="number" min="1" max={site.w} value={cursor.x+1} onInput={e => onCursor({...cursor,x:Number(e.currentTarget.value)-1})}/></label>
        <label>{t('port.content.campus.row')}<input type="number" min="1" max={site.d} value={cursor.y+1} onInput={e => onCursor({...cursor,y:Number(e.currentTarget.value)-1})}/></label>
        <label><input type="checkbox" checked={cursor.turned} onChange={e=>onCursor({...cursor,turned:e.currentTarget.checked})}/>{t('port.content.campus.turnBuilding')}</label>
      </div>
      <p>{t('port.content.campus.goodwill',{value:campusGoodwill(league)})}</p>
      <div class="campus-actions">
        {quote.kind==='s' && button({op:'buy',site:cursor.site,x:cursor.x,y:cursor.y},t('port.content.campus.buyLand',{amount:money(quote.cost)}))}
        {quote.kind==='c' && !quote.canReturn && button({op:'lease',site:cursor.site,x:cursor.x,y:cursor.y},t('port.content.campus.leaseLand',{amount:money(quote.annual)}))}
        {quote.canReturn && button({op:'return',site:cursor.site,x:cursor.x,y:cursor.y},t('port.content.campus.returnLand'))}
        {def && !def.attach && !['office','ballpark'].includes(def.id) && (!def.legacy || existing) &&
          button({op:existing?'move':'build',building:def.id,...cursor},t(existing?'port.content.campus.moveBuilding':'port.content.campus.placeBuilding'))}
      </div>
    </fieldset>
  </section>;
}
