import { useState } from 'preact/hooks';
import { EquipmentMeasurements } from './MeasuredSavant';
import { isPitcher } from '../league/players';
import { displayText, t } from '../i18n';
import { EQUIPMENT, TIER_FROM, TIER_NEEDS, equipmentDef } from '../content/data/equipment';
import { contentMoney } from '../content/money';
import { installedEquipment, equipmentAnalysts, equipmentMaintenance, equipmentProblem, equipmentReason } from '../league/club-equipment';
import { playsHistory } from '../league/era';
import type { LeagueState } from '../league/state';
import type { Action } from '../league/actions';
import { money } from './format';
import './AnalysisEquipment.css';
import { MonoGlyph, EQUIPMENT_GLYPH } from './MonoGlyph';

export function AnalysisEquipment({league,act}:{league:LeagueState;act:(a:Action)=>void}) {
  const owned=installedEquipment(league),analysts=equipmentAnalysts(league),used=owned.reduce((n,id)=>n+equipmentDef(id).staff,0);
  const year=league.offseason?.year??league.year;
  const [search,setSearch]=useState(''),[report,setReport]=useState('');
  const candidates=Object.values(league.players).filter(p=>(p.status==='amateur'||!p.teamId&&p.origin.kind==='foreign')&&p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).slice(0,50);
  return <section class="analysis-equipment">
    <h3>{t('port.content.equipment.ui.title')}</h3>
    <p>{t('port.content.equipment.ui.free')}</p>
    <p>{t('port.content.equipment.ui.analysts',{used,total:analysts})} · {t('port.content.equipment.ui.maintenance',{amount:money(equipmentMaintenance(league))})}</p>
    {([1,2,3,4] as const).map(tier=>{
      const needs=TIER_NEEDS[tier],yearBlocked=playsHistory()&&year<TIER_FROM[tier];
      const locked=yearBlocked||needs.some(id=>!owned.includes(id));
      return <section key={tier} class={`equipment-tier${locked?' locked':''}`}>
        <div class="content-section-head"><h4>{t('port.content.equipment.ui.tier',{tier})}</h4></div>
        {locked&&<p class="muted small">{yearBlocked?t('port.content.equipment.ui.from',{year:TIER_FROM[tier]}):
          t('port.content.equipment.ui.needs',{names:needs.map(id=>displayText(equipmentDef(id).label)).join(' · ')})}</p>}
        <div class="equipment-grid content-grid">{EQUIPMENT.filter(e=>e.tier===tier).map(e=>{
          const problem=equipmentProblem(league,e.id),has=owned.includes(e.id);
          return <article key={e.id} class={`equipment-card content-card${has?' is-active':locked?' is-locked':''}`} data-equipment={e.id}>
            <div class="content-card-head"><MonoGlyph name={EQUIPMENT_GLYPH[e.id]??'dot'}/><h4>{displayText(e.label)}</h4>{has&&<span class="card-tag">{t('port.content.equipment.ui.installed')}</span>}</div>
            {e.scope&&<p class="small">{t(`port.content.equipment.scope.${e.scope}`)}</p>}
            <p class="small muted">{t(`port.content.equipment.detail.${e.id}` as 'port.content.equipment.detail.portableTracker')}</p>
            <dl><dt>{t('port.content.equipment.ui.cost')}</dt><dd>{money(contentMoney(e.cost))}</dd>
              <dt>{t('port.content.equipment.ui.upkeep')}</dt><dd>{money(contentMoney(e.upkeep))}</dd>
              <dt>{t('port.content.equipment.ui.staff')}</dt><dd>{e.staff}</dd></dl>
            <button type="button" disabled={!!problem} onClick={()=>act({kind:'equipment',id:e.id})}>
              {t(has?'port.content.equipment.ui.installed':'port.content.equipment.ui.install')}</button>
            {problem&&!has&&<p class="muted small">{displayText(equipmentReason(problem))}</p>}
          </article>;
        })}</div>
      </section>;
    })}
    <section class="equipment-reports"><h4>{t('port.content.measured.scoutTitle')}</h4>
      <label>{t('port.content.measured.search')} <input type="search" value={search} onInput={e=>setSearch(e.currentTarget.value)}/></label>
      <select aria-label={t('port.content.measured.choose')} value={report} onChange={e=>setReport(e.currentTarget.value)}><option value="">{t('port.content.measured.choose')}</option>{candidates.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {report&&league.players[report]&&<EquipmentMeasurements league={league} id={report} pitcher={isPitcher(league.players[report]!)}/>}
    </section>
  </section>;
}
