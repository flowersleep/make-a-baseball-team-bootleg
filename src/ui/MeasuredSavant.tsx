import { isBarrel } from '../league/battedball';
import { useState } from 'preact/hooks';
import { displayText,t } from '../i18n';
import { clubContentEnabled } from '../content/flags';
import { EQUIPMENT,equipmentDef } from '../content/data/equipment';
import { SAVANT_VIEWS,viewOpen,type SavantView } from '../content/savant/views';
import { OBS_PITCHES } from '../content/data/observation-model';
import { OBS_POS } from '../content/data/game-observer';
import { installedEquipment } from '../league/club-equipment';
import { measuredRA9,measuredFarmLabel,measurementScope,measurementSummary,observationHistory,scoutingMeasurement } from '../league/club-measurements';
import { FASTBALL_LABELS,PITCH_LABELS,type PitchType } from '../league/pitches';
import type { LeagueState } from '../league/state';
import type { ObservationSeason } from '../league/club-observations';
import './MeasuredSavant.css';
type Key=Parameters<typeof t>[0];
const msg=(id:string)=>t(`port.content.measured.${id}` as Key);
const pitchName=(n:string)=>{const key=OBS_PITCHES[Number(n)]!;return displayText((FASTBALL_LABELS as Record<string,string>)[key]??PITCH_LABELS[key as PitchType]??key);};
const number=(n:number|null,places=1)=>n===null?'—':n.toFixed(places);
const empty=()=> <p class="muted small">{msg('noData')}</p>;
const metric=(label:string,value:number|null,unit:string,places=1)=> <div class="measured-value"><span>{label}</span><strong class="num">{number(value,places)}<small>{unit}</small></strong></div>;
function CountRows({book,pitcher,byPitch,ra9}:{book?:ObservationSeason;pitcher:boolean;byPitch:boolean;ra9:number}){
 const source=byPitch?book?.pitchCounts:pitcher?book?.pit:book?.bat,rows=Object.entries(source??{}).sort(([a],[b])=>+a-+b);
 if(!rows.length)return empty();
 return <><p class="muted small">{msg('countNote')}</p><div class="table-wrap"><table class="record-table small"><thead><tr>{byPitch&&<th>{msg('pitch')}</th>}<th>{msg('count')}</th><th>PA</th>{byPitch?<th>RV</th>:<><th>AB</th><th>H</th><th>HR</th><th>BB</th><th>K</th></>}</tr></thead>
  <tbody>{rows.map(([code,r])=>{const count=Number(code)%12;return <tr key={code}>{byPitch&&<th>{pitchName(String(Math.floor(Number(code)/12)))}</th>}<th>{Math.floor(count/3)}–{count%3}</th><td class="num">{r[0]}</td>{byPitch?<td class="num">{(ra9*r[1]!/27-r[2]!).toFixed(2)}</td>:[1,2,4,5,7].map(i=><td class="num" key={i}>{r[i]}</td>)}</tr>;})}</tbody></table></div>{byPitch&&<p class="muted small">{msg('rvNote')}</p>}</>;
}
export function MeasuredCountCard({league,id,pitcher,byPitch=false}:{league:LeagueState;id:string;pitcher:boolean;byPitch?:boolean}){
 const books=observationHistory(league,id),[choice,setChoice]=useState(''),selected=books.find(b=>b.key===choice)??books[0];
 if(!clubContentEnabled())return <p class="muted small">{t('port.content.savant.ui.countUnavailable')}</p>;
 return <><ReportSelect books={books} selected={selected?.key} change={setChoice}/><CountRows book={selected?.book} pitcher={pitcher} byPitch={byPitch} ra9={measuredRA9(league,selected?.year??league.year,selected?.farm??false,selected?.period)}/></>;
}
function ReportSelect({books,selected,change}:{books:ReturnType<typeof observationHistory>;selected?:string;change:(key:string)=>void}){
 return books.length>0?<label class="small">{msg('period')} <select value={selected} onChange={e=>change(e.currentTarget.value)}>{books.map(b=><option key={b.key} value={b.key}>{b.year} · {b.period==='post'?msg('post'):b.period==='exhibition'?msg('exhibition'):b.farm?displayText(measuredFarmLabel()):msg('major')}</option>)}</select></label>:null;
}
function Bars({rows,unit=''}:{rows:{name:string;value:number}[];unit?:string}){
 const max=Math.max(1,...rows.map(r=>Math.abs(r.value)));
 return <ul class="measured-bars">{rows.map((r,i)=><li key={i}><span>{r.name}</span><span class="measured-bar" style={{width:`${Math.max(1,Math.abs(r.value)/max*100)}%`}}/><span class="num">{r.value.toFixed(1)}{unit}</span></li>)}</ul>;
}
// Shade the existing barrel rule; no new event classification or game-side work.
const barrelBoundary=Array.from({length:83},(_,i)=>158+i).map(ev=>{
 const angles=Array.from({length:181},(_,j)=>j-90).filter(la=>isBarrel(ev,la));
 return {x:30+(ev-50)/190*280,low:175-(angles[0]!+90)/180*160,high:175-(angles.at(-1)!+90)/180*160};
});
const barrelPolygon=[...barrelBoundary.map(p=>`${p.x},${p.low}`),...[...barrelBoundary].reverse().map(p=>`${p.x},${p.high}`)].join(' ');
function Body({view,data,catcher}:{view:SavantView;data:ReturnType<typeof measurementSummary>;catcher:boolean}){
 const d=data;
 switch(view.id){
  case 'evLaScatter':return d.balls.length?<figure><svg viewBox="0 0 320 200" role="img" aria-label={msg('evLa')}>
    <polygon points={barrelPolygon} fill="var(--accent)" opacity=".08"/><path d="M30 10V175H310" fill="none" stroke="var(--muted)"/>{[-60,0,60].map(a=><g key={a}><path d={`M30 ${175-(a+90)/180*160}H310`} stroke="var(--rule)"/><text x="2" y={179-(a+90)/180*160}>{a}°</text></g>)}
    {d.balls.map(([ev,la],i)=><circle key={i} cx={30+Math.max(0,Math.min(1,(ev!/10-50)/190))*280} cy={175-(la!+90)/180*160} r="2" fill="var(--accent)" opacity=".35"><title>{(ev!/10).toFixed(1)} km/h · {la}°</title></circle>)}
    <text x="32" y="194">50</text><text x="255" y="194">240 km/h</text></svg><figcaption>{t('port.content.measured.bipNote',{n:d.balls.length})}</figcaption></figure>:empty();
  case 'spinRate':return Object.keys(d.spin).length?<Bars rows={Object.entries(d.spin).map(([k,v])=>({name:pitchName(k),value:v[0]!/10}))} unit="%"/>:empty();
  case 'spinAxis':case 'gripVideo':return Object.keys(d.spin).length?<div class="measured-axes">{Object.entries(d.spin).map(([key,row])=>{const a=row[1]!/10*Math.PI/180;return <figure key={key}><svg viewBox="0 0 100 100" role="img" aria-label={`${pitchName(key)} ${row[1]!/10}°`}><circle cx="50" cy="50" r="36" fill="none" stroke="var(--rule)"/><path d={`M50 50L${50+Math.sin(a)*34} ${50-Math.cos(a)*34}`} stroke="var(--accent)" stroke-width="3"/><circle cx="50" cy="50" r="3" fill="currentColor"/></svg><figcaption>{pitchName(key)} · {number(row[1]!/10)}°</figcaption></figure>;})}</div>:empty();
  case 'pitchTempo':return metric(msg('tempo'),d.tempo,'s');
  case 'sprintSpeed':return metric(msg('homeFirst'),d.homeToFirst,'s',2);
  case 'baserunningValue':return d.opportunities?<><p>{t('port.content.measured.extraBase',{n:d.extra,total:d.opportunities})}</p>{metric(msg('extraRate'),d.extra/d.opportunities*100,'%')}</>:empty();
  case 'oaaMap':return d.chances?<><svg viewBox="0 0 300 230" role="img" aria-label={msg('fieldNote')}><path d="M150 220L20 90Q150 -40 280 90Z" fill="var(--tint,#eef2ee)" stroke="var(--rule)"/>{Object.entries(d.fields).map(([key,r])=>{const coords=[[150,145],[150,206],[220,153],[190,110],[80,153],[110,110],[65,65],[150,35],[235,65],[150,215]][Number(key)]!;return <g key={key}><circle cx={coords[0]} cy={coords[1]} r="21" fill="var(--paper)" stroke="var(--accent)"/><text x={coords[0]} y={coords[1]!-3} text-anchor="middle">{OBS_POS[Number(key)]}</text><text x={coords[0]} y={coords[1]!+11} text-anchor="middle">{(r[1]!/r[0]!/10).toFixed(0)}%</text></g>;})}</svg><p>{t('port.content.measured.fieldTotals',{n:d.chances,made:d.made,errors:d.errors})}</p><p class="muted small">{msg('fieldNote')}</p></>:empty();
  case 'jumps':return metric(msg('route'),d.routeEfficiency,'%');
  case 'armStrength':return metric(msg('throwSpeed'),d.throwSpeed,'km/h');
  case 'popTime':return catcher?metric(msg('pop'),d.popTime,'s',2):empty();
  case 'batSpeed':return <>{metric(msg('batSpeed'),d.batSpeed,'km/h')}{metric(msg('swingLength'),d.swingLength,'m',2)}</>;
  case 'squaredUp':return metric(msg('squared'),d.squaredUp,'%');
  case 'attackAngle':return Object.keys(d.angles).length?<Bars rows={Object.entries(d.angles).sort(([a],[b])=>+a-+b).map(([a,n])=>({name:`${a}°`,value:n}))}/>:empty();
  case 'mechanics':{const points=d.form;if(!points.length)return empty();const latest=points.at(-1)!.value,prior=points.slice(-5,-1),baseline=prior.length?prior.reduce((n,p)=>n+p.value,0)/prior.length:latest,warn=Math.abs(latest-baseline)>=1;
   return <><svg viewBox="0 0 320 130" role="img" aria-label={msg('drift')}><path d="M10 65H310" stroke="var(--rule)"/><polyline points={points.map((p,i)=>`${10+i/Math.max(1,points.length-1)*300},${65-p.value*18}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2"/>{points.map((p,i)=><circle key={p.date} cx={10+i/Math.max(1,points.length-1)*300} cy={65-p.value*18} r="2" fill="var(--accent)"><title>{p.date} · {p.value.toFixed(2)}°</title></circle>)}</svg>{metric(msg('drift'),latest,'°',2)}{warn&&<p role="status">{msg('warning')}</p>}</>;
  }
  default:return empty();
 }
}
export function EquipmentMeasurements({league,id,pitcher}:{league:LeagueState;id:string;pitcher:boolean}){
 const books=observationHistory(league,id),[choice,setChoice]=useState(''),selected=books.find(b=>b.key===choice)??books[0];
 const owned=installedEquipment(league),scope=measurementScope(league,id,selected?.book),data=measurementSummary(scope.parks,pitcher),p=league.players[id];
 if(!clubContentEnabled()||!p)return null;
 const scouting=scope.scope==='amateur'||scope.scope==='overseas';
 const report=scouting&&scope.allowed?scoutingMeasurement(p):null;
 const views=SAVANT_VIEWS.filter(v=>v.gate.kind==='equipment'&&(v.who==='both'||v.who===(pitcher?'pit':'bat'))&&v.group!=='scouting');
 return <section class="measured-savant sheet-box savant-wide"><h3>{msg('title')}</h3><p class="muted small">{msg('modelNote')}</p>
  <ReportSelect books={books} selected={selected?.key} change={setChoice}/><p class="small">{t(`port.content.equipment.scope.${scope.scope}` as Key)}</p>
  {scouting?<section class="measured-card"><h4>{displayText(SAVANT_VIEWS.find(v=>v.id===(scope.scope==='amateur'?'amateurBoard':'overseasBoard'))!.label)}</h4>{report?<><p>{msg('scoutNote')}</p>{pitcher?<>{metric(msg('tempo'),report.p[0]!/10,'s')}<Bars rows={Object.entries(report.spin).map(([k,r])=>({name:pitchName(k),value:r[0]!/10}))} unit="%"/></>:<>{metric(msg('batSpeed'),report.b[0]!/10,'km/h')}{metric(msg('homeFirst'),report.b[4]!/100,'s',2)}</>}</>:<p>{t('port.content.measured.requires',{name:displayText(equipmentDef(scope.scope==='amateur'?'showcaseKit':'globalFeed').label)})}</p>}</section>:
   <div class="measured-grid">{views.map(v=>{const open=viewOpen(v,owned)&&scope.allowed;
    return <section key={v.id} class={`measured-card${open?'':' locked'}`} data-measured={v.id}><h4>{displayText(v.label)}</h4>{open?<Body view={v} data={data} catcher={p.position==='C'||!!data.fields[1]}/>:<><div class="measurement-placeholder" aria-hidden="true"/><p>{v.gate.kind==='equipment'&&!owned.includes(v.gate.id)?t('port.content.measured.requires',{name:displayText(equipmentDef(v.gate.id).label)}):msg('scopeLocked')}</p></>}</section>;
   })}</div>}
  {owned.includes('platform')&&!scouting&&scope.allowed&&<section class="measured-card"><h4>{msg('combined')}</h4><p>{EQUIPMENT.filter(e=>owned.includes(e.id)).map(e=>displayText(e.label)).join(' · ')}</p>{metric(pitcher?msg('tempo'):msg('batSpeed'),pitcher?data.tempo:data.batSpeed,pitcher?'s':'km/h')}{metric(pitcher?msg('drift'):msg('homeFirst'),pitcher?data.drift:data.homeToFirst,pitcher?'°':'s',2)}</section>}
 </section>;
}
