import { campusFacilitySpec as facilitySpec } from './campus-copy';
import { useMemo, useState } from 'preact/hooks';
import { displayText, k, t } from '../i18n';
import type { Action } from '../league/actions';
import type { FacilityKind, LeagueState } from '../league/state';
import { FACILITY_KINDS, facilityLevel, facilityOptions, facilityUpkeep } from '../league/facilities';
import { clubContentEnabled } from '../content/flags';
import { viewCampus } from '../league/club-campus';
import { CampusConstruction, type CampusCursor } from './CampusConstruction';
import { fromFacilities } from '../content/campus/legacy';
import { buildingForFacility, buildingDef } from '../content/campus/catalog';
import { CampusGlyph, CampusMap } from './CampusMap';
import { money } from './format';
import { FacilityCompare, FacilityFundingPicker } from './FacilityFunding';

/** Existing facility decisions use their original actions, prices and completion dates. */
export function CampusFacilities({ league, act }: { league: LeagueState; act: (action: Action) => void }) {
  const u = league.user!;
  const enabled = clubContentEnabled();
  const campus = useMemo(() => enabled ? viewCampus(league) : fromFacilities(u.facilities ?? {}, u.facilityWorks ?? []), [league, u.facilities, u.facilityWorks, u.campus, enabled]);
  const [selected, setSelected] = useState<string | null>('ballpark');
  const [cursor,setCursor] = useState<CampusCursor>({site:'stadium',x:9,y:1,turned:false});
  const select = (id: string) => {
    setSelected(id);
    const p = campus.placements.find(p=>p.building===id), def=buildingDef(id);
    if(p) setCursor({site:p.site,x:p.x,y:p.y,turned:p.turned});
    else if(def.zone==='development') setCursor({site:'farm',x:5,y:2,turned:false});
  };
  const options = facilityOptions(league), upkeep = facilityUpkeep(league, u.teamId);
  const names = Object.fromEntries(FACILITY_KINDS.map(kind => [buildingForFacility(kind)!.id, facilitySpec(kind).label]));
  const def = selected ? buildingDef(selected) : null;
  const kind = def?.legacy as FacilityKind | undefined;
  const spec = kind ? facilitySpec(kind) : null;
  const level = kind ? facilityLevel(league, kind) : 0;
  const option = kind ? options.find(row => row.kind === kind) : null;
  // Only the cash is short: another way to pay may still start it.
  const freeBlock = kind && enabled ? facilityOptions(league, 0).find(row => row.kind === kind)?.blocked ?? null : null;
  const next = spec && option ? spec.levels[option.level - 1]! : null;
  const work = kind ? u.facilityWorks?.find(w => w.kind === kind && w.level > level) : null;
  const works = (u.facilityWorks ?? []).filter(w => (u.facilities?.[w.kind] ?? 0) < w.level);
  return <div class="campus-facilities">
    <p class="muted">{t('ui.office.facilities.40f51d90', { value: ' ',
      value2: upkeep.ballpark ? k('ui.office.facilities.26b4e2d2', { money: money(upkeep.ballpark) }) : k('ui.office.facilities.d58fa73a'),
      value3: upkeep.training ? k('ui.office.facilities.26b4e2d2', { money: money(upkeep.training) }) : k('ui.office.facilities.d58fa73a') })}</p>
    {works.length > 0 && <p>{t('ui.office.facilities.48f9a41d', { value: works.map(w => k('ui.office.facilities.40c13d17', { label: facilitySpec(w.kind).label, level: w.level, opens: w.opens })).join(', ') })}</p>}
    <CampusMap campus={campus} season={league.offseason?.year ?? league.year} selected={selected} onSelect={select} names={names}
      focusSite={enabled ? cursor.site : undefined}
      onCell={enabled ? (site,x,y)=>setCursor({...cursor,site,x,y}) : undefined}
      preview={enabled && def && !def.attach && !['office','ballpark'].includes(def.id) ? {building:def.id,...cursor} : undefined} />
    <section class="campus-detail" aria-live="polite" aria-label={t('port.content.campus.details')}>
      {def && <h3><CampusGlyph id={def.id} /> {displayText(spec?.label ?? def.label)}</h3>}
      {spec ? <>
        <p>{displayText(spec.note)}</p>
        <p>{level ? t('ui.office.facilities.ae6cf329', { level, effect: spec.levels[level - 1]!.effect }) : t('ui.office.facilities.d58fa73a')}</p>
        {work && <p>{t('ui.office.facilities.40c13d17', { label: spec.label, level: work.level, opens: work.opens })}</p>}
        {option && next && <>
          <p>{t('ui.office.facilities.4f82a0da', { level: option.level, effect: next.effect, opens: option.opens })}</p>
          <dl class="campus-costs"><div><dt>{t('ui.office.facilities.47546b51')}</dt><dd>{money(option.cost)}</dd></div>
            <div><dt>{t('ui.office.facilities.e5e81174')}</dt><dd>{t('ui.office.facilities.26b4e2d2', { money: money(next.upkeep) })}</dd></div></dl>
          {enabled ? <FacilityFundingPicker league={league} kind={kind!} cost={option.cost} disabled={!!freeBlock} act={act} />
            : <button type="button" disabled={!!option.blocked} title={displayText(option.blocked ?? '')}
            onClick={() => act({ kind: 'facility', facility: kind! })}>{t('ui.office.facilities.c9f20f50')}</button>}
          {(enabled ? freeBlock : option.blocked) && <p class="muted small">{displayText((enabled ? freeBlock : option.blocked)!)}</p>}
        </>}
        {!option && <p>{t('ui.office.facilities.14ab5a3d')}</p>}
        {enabled && kind && <FacilityCompare league={league} kind={kind} level={level} maxLevel={spec.levels.length} />}
      </> : <p>{t('port.content.campus.selectFacility')}</p>}
    </section>
    {(['ballpark', 'training'] as const).map(group => <section key={group}>
      <h3>{t(group === 'ballpark' ? 'ui.office.facilities.51cd520c' : 'ui.office.facilities.3de88399')}</h3>
      <div class="campus-facility-list">
        {FACILITY_KINDS.filter(kind => facilitySpec(kind).group === group).map(kind => {
          const spec = facilitySpec(kind), def = buildingForFacility(kind)!, level = facilityLevel(league, kind);
          return <button type="button" key={kind} aria-pressed={selected === def.id} onClick={() => select(def.id)}>
            <CampusGlyph id={def.id} /><span><strong>{displayText(spec.label)}</strong><span class="small">
              {level ? t('port.content.campus.level', { level }) : t('ui.office.facilities.d58fa73a')}</span></span>
          </button>;
        })}
      </div>
    </section>)}
    {enabled && <CampusConstruction league={league} campus={campus} selected={selected} onSelect={select} cursor={cursor} onCursor={setCursor} act={act}/>}
  </div>;
}
