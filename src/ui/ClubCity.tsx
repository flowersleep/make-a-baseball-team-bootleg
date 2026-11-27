import { useState } from 'preact/hooks';
import { displayText,t } from '../i18n';
import { contentMoney } from '../content/money';
import { CITY_PROJECTS } from '../content/city/districts';
import { viewCity,cityProjectProblem,cityProjectReason,clubCityEffect } from '../league/club-city';
import { CityMap } from './CityMap';
import { money } from './format';
import type { LeagueState } from '../league/state';
import type { Action } from '../league/actions';
import './ClubCity.css';
import { MonoGlyph, CITY_GLYPH } from './MonoGlyph';
const key=(s:string)=>`port.content.city.ui.${s}` as Parameters<typeof t>[0];
export function ClubCity({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const [selected,setSelected]=useState<string|null>(null),city=viewCity(league),open=!!league.user?.independent;
 return <section class="club-city"><h3>{t(key('title'))}</h3><p class="muted small">{t(key('shared'))}</p>
  <div class="city-summary sheet-box"><p>{t(key('goodwill'),{n:Math.round(city.goodwill)})}</p><p>{t(key('footfall'),{n:clubCityEffect(league,'footfall')})}</p><p>{t(!open?key('closed'):city.cityYear===league.year?key('used'):key('available'))}</p></div>
  <CityMap cityId={league.user!.settings.cityId} projects={city.projects} season={league.year} count={city.cityCount??0} open={open} selected={selected} onSelect={setSelected}/>
  <div class="city-project-grid content-grid">{CITY_PROJECTS.map(p=>{
   const row=city.projects.find(x=>x.id===p.id),problem=cityProjectProblem(league,p.id);
   return <article key={p.id} data-city-project={p.id} class={`city-project content-card${selected===p.id?' selected':''}${row?' is-active':problem?' is-locked':''}`}>
    <div class="content-card-head"><MonoGlyph name={CITY_GLYPH[p.id]??'dot'}/><h4><button class="city-project-name" aria-pressed={selected===p.id} onClick={()=>setSelected(p.id)}>{displayText(p.label)}</button></h4></div>
    <dl><dt>{t('port.content.invest.ui.cost')}</dt><dd class="num">{money(contentMoney(p.cost))}</dd><dt>{t(key('requiresGoodwill'))}</dt><dd>{p.goodwill}</dd><dt>{t('port.content.invest.ui.starts')}</dt><dd>{row?.readyIn??league.year+p.build}</dd></dl>
    <ul class="small">{Object.entries(p.effects).map(([effect,value])=><li key={effect}>{t(key(`effect.${effect}`))} {value>0?'+':''}{Math.abs(value)<1?`${Math.round(value*100)}%`:value}{effect==='popularity'&&<span> · {t(key('fade'))}</span>}</li>)}</ul>
    {p.request&&<p class="small muted">{t(key('request'),{n:Math.round(Math.min(.9,city.goodwill/100)*100)})}</p>}
    {row&&<p>{t(row.readyIn<=league.year?'port.content.invest.ui.active':'port.content.invest.ui.opens',{year:row.readyIn})}</p>}
    <button disabled={!!problem} onClick={()=>act({kind:'cityProject',id:p.id})}>{t(row?key('built'):p.request?key('requestButton'):key('start'))}</button>
    {problem&&!row&&<p class="muted small">{displayText(cityProjectReason(problem))}</p>}
   </article>;
  })}</div>
 </section>;
}
