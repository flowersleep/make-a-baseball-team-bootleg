import { campusFacilitySpec as facilitySpec } from './campus-copy';
import { useMemo, useState } from 'preact/hooks';
import { displayText, k, t } from '../i18n';
import type { Action } from '../league/actions';
import type { FacilityKind, LeagueState } from '../league/state';
import { FACILITY_KINDS, facilityLevel, facilityOptions, facilityUpkeep } from '../league/facilities';
import { fromFacilities } from '../content/campus/legacy';
import { buildingForFacility, buildingDef } from '../content/campus/catalog';
import { CampusGlyph, CampusMap } from './CampusMap';
import { money } from './format';

/** Existing facility decisions use their original actions, prices and completion dates. */
export function CampusFacilities({ league, act }: { league: LeagueState; act: (action: Action) => void }) {
  const u = league.user!;
  const campus = useMemo(() => fromFacilities(u.facilities ?? {}, u.facilityWorks ?? []), [league, u.facilities, u.facilityWorks]);
  const [selected, setSelected] = useState<string | null>('ballpark');
  const options = facilityOptions(league), upkeep = facilityUpkeep(league, u.teamId);
  const names = Object.fromEntries(FACILITY_KINDS.map(kind => [buildingForFacility(kind)!.id, facilitySpec(kind).label]));
  const def = selected ? buildingDef(selected) : null;
  const kind = def?.legacy as FacilityKind | undefined;
  const spec = kind ? facilitySpec(kind) : null;
  const level = kind ? facilityLevel(league, kind) : 0;
  const option = kind ? options.find(row => row.kind === kind) : null;
  const next = spec && option ? spec.levels[option.level - 1]! : null;
  const work = kind ? u.facilityWorks?.find(w => w.kind === kind && w.level > level) : null;
  const works = (u.facilityWorks ?? []).filter(w => (u.facilities?.[w.kind] ?? 0) < w.level);
  return <div class="campus-facilities">
    <p class="muted">{t('ui.office.facilities.40f51d90', { value: ' ',
      value2: upkeep.ballpark ? k('ui.office.facilities.26b4e2d2', { money: money(upkeep.ballpark) }) : k('ui.office.facilities.d58fa73a'),
      value3: upkeep.training ? k('ui.office.facilities.26b4e2d2', { money: money(upkeep.training) }) : k('ui.office.facilities.d58fa73a') })}</p>
    {works.length > 0 && <p>{t('ui.office.facilities.48f9a41d', { value: works.map(w => k('ui.office.facilities.40c13d17', { label: facilitySpec(w.kind).label, level: w.level, opens: w.opens })).join(', ') })}</p>}
    <CampusMap campus={campus} season={league.offseason?.year ?? league.year} selected={selected} onSelect={setSelected} names={names} />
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
          <button type="button" disabled={!!option.blocked} title={displayText(option.blocked ?? '')}
            onClick={() => act({ kind: 'facility', facility: kind! })}>{t('ui.office.facilities.c9f20f50')}</button>
          {option.blocked && <p class="muted small">{displayText(option.blocked)}</p>}
        </>}
        {!option && <p>{t('ui.office.facilities.14ab5a3d')}</p>}
      </> : <p>{t('port.content.campus.selectFacility')}</p>}
    </section>
    {(['ballpark', 'training'] as const).map(group => <section key={group}>
      <h3>{t(group === 'ballpark' ? 'ui.office.facilities.51cd520c' : 'ui.office.facilities.3de88399')}</h3>
      <div class="campus-facility-list">
        {FACILITY_KINDS.filter(kind => facilitySpec(kind).group === group).map(kind => {
          const spec = facilitySpec(kind), def = buildingForFacility(kind)!, level = facilityLevel(league, kind);
          return <button type="button" key={kind} aria-pressed={selected === def.id} onClick={() => setSelected(def.id)}>
            <CampusGlyph id={def.id} /><span><strong>{displayText(spec.label)}</strong><span class="small">
              {level ? t('port.content.campus.level', { level }) : t('ui.office.facilities.d58fa73a')}</span></span>
          </button>;
        })}
      </div>
    </section>)}
  </div>;
}
