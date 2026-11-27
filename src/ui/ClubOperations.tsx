import {useMemo,useState} from 'preact/hooks';
import {lazy,Suspense} from 'preact/compat';
import {t,displayText,type MessageKey} from '../i18n';
import {POLICIES,BOARD_EVENTS,EXHIBITS} from '../content/systems/systems';
import {policyProblem} from '../league/club-policies';
import {museumSlots} from '../league/club-museum';
import {clubRelations} from '../league/club-relations';
import type {LeagueState} from '../league/state';
import type {Action} from '../league/actions';
import './ClubOperations.css';
import {MonoGlyph,EXHIBIT_GLYPH} from './MonoGlyph';
const POLICY_GLYPH:Record<string,string>={dataBall:'tracker',youthFirst:'school',hometown:'home',winNow:'trophy',austerity:'report',fanFirst:'people'};
const tx=(key:string,vars?:Record<string,string|number>)=>t(`port.content.operations.${key}` as MessageKey,vars);
type Panel='policies'|'events'|'museum'|'reel'|'relations';
// The office and read-only projections must not initialize the browser renderer.
const RecordedRelay=lazy(()=>import('../match/MatchRelay').then(m=>({default:m.MatchRelay})));
export function ClubOperations({league,act,onPlayer}:{league:LeagueState;act:(a:Action)=>void;onPlayer?:(id:string)=>void}){
 const [panel,setPanel]=useState<Panel>('policies');
 return <section class="club-operations"><div class="segmented" role="group" aria-label={tx('title')}>
  {(['policies','events','museum','reel','relations'] as Panel[]).map(id=><button type="button" aria-pressed={panel===id} onClick={()=>setPanel(id)}>{tx(id)}</button>)}
 </div>
 {panel==='policies'&&<Policies league={league} act={act}/>}
 {panel==='events'&&<Events league={league} act={act}/>}
 {panel==='museum'&&<Museum league={league} act={act}/>}
 {panel==='reel'&&<Reel league={league}/>}
 {panel==='relations'&&<Relations league={league} onPlayer={onPlayer}/>}
 </section>;
}
function Policies({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const [selected,setSelected]=useState(league.user!.policies??[]),problem=policyProblem(league,selected);
 return <div><h3>{tx('policies')}</h3><p class="muted">{tx(league.user!.independent?'policy.independent':'policy.help')}</p>
 <div class="operation-cards content-grid">{POLICIES.map(p=><label class={`operation-card content-card ${selected.includes(p.id)?'selected is-active':''}`}><span class="content-card-head"><MonoGlyph name={POLICY_GLYPH[p.id]??'clipboard'}/><strong>{displayText(p.label)}</strong><input type="checkbox" checked={selected.includes(p.id)} disabled={!selected.includes(p.id)&&selected.length===3} onChange={()=>setSelected(old=>old.includes(p.id)?old.filter(id=>id!==p.id):[...old,p.id])}/></span><ul>{p.plus.map(line=><li>{displayText(line)}</li>)}{p.minus.map(line=><li class="muted">{displayText(line)}</li>)}</ul></label>)}</div>
 <p>{tx('policy.slots',{count:selected.length})}</p>{problem&&<p role="status">{tx(`policy.${problem}`)}</p>}
 <button type="button" class="primary" disabled={!!problem} onClick={()=>act({kind:'clubPolicies',ids:selected})}>{tx('apply')}</button>
 </div>;
}
function Events({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const book=league.user!.clubEvents,p=book?.pending,e=BOARD_EVENTS.find(e=>e.id===p?.id);
 return <div><h3>{tx('events')}</h3><p class="muted">{tx('event.help')}</p>{e?<article class="operation-card content-card"><div class="content-card-head"><MonoGlyph name="calendar"/><h4>{displayText(e.text)}</h4></div><div class="actions">{e.options.map((o,i)=><button type="button" onClick={()=>act({kind:'clubEvent',id:e.id,answer:i as 0|1})}>{displayText(o.label)}</button>)}</div></article>:<p>{tx('event.none')}</p>}
 <ul>{book?.records.slice(-4).reverse().map(r=><li>{r.year} · {displayText(BOARD_EVENTS.find(e=>e.id===r.id)!.text)} — {r.expired?tx('event.expired'):displayText(BOARD_EVENTS.find(e=>e.id===r.id)!.options[r.answer??0].label)}</li>)}</ul></div>;
}
function Museum({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const m=league.user!.museum,slots=museumSlots(league),[selected,setSelected]=useState(m?.display??[]);
 return <div><h3>{tx('museum')}</h3><p class="muted">{tx('museum.help',{count:slots})}</p><div class="operation-cards content-grid">{EXHIBITS.map(e=>{const earned=m?.earned.find(r=>r.id===e.id);return <label class={`operation-card content-card ${earned?(selected.includes(e.id)?'is-active':''):'locked is-locked'}`}><span class="content-card-head"><MonoGlyph name={EXHIBIT_GLYPH[e.id]??'trophy'}/><strong>{displayText(e.label)}</strong><input type="checkbox" disabled={!earned||!selected.includes(e.id)&&selected.length>=slots} checked={selected.includes(e.id)} onChange={()=>setSelected(old=>old.includes(e.id)?old.filter(id=>id!==e.id):[...old,e.id])}/></span><p>{earned?`${earned.date}${earned.player?' · '+displayText(league.players[earned.player]?.name??''):''}`:tx('museum.locked')}</p><small>{tx('museum.bonus',{value:(e.rarity*.2).toFixed(1)})}</small></label>;})}</div>
 <button type="button" disabled={!m||selected.length>slots} onClick={()=>act({kind:'museumDisplay',ids:selected})}>{tx('apply')}</button></div>;
}
function Reel({league}:{league:LeagueState}){
 const r=league.user!.reel??league.user!.reelWork,[chosen,setChosen]=useState<number|null>(null),m=chosen===null?null:r?.moments[chosen],game=m?r?.games[m.gameId]:null;
 const replay=useMemo(()=>game?.log&&m?{...league,boxes:{...league.boxes,[m.gameId]:game.box},pbp:{...league.pbp,[m.gameId]:game.log}}:null,[league,game,m]);
 const recorded=!!m?.event.trace,club=(id:string)=>displayText(league.teams.find(t=>t.id===id)?.short??id);
 return <div><h3>{tx('reel')} {r?.year}</h3><p class="muted">{tx('reel.help')}</p>{!r?.moments.length&&<p>{tx('reel.none')}</p>}<ol>{r?.moments.map((x,i)=><li><button type="button" class="link" onClick={()=>setChosen(i)}>{x.date} · {tx(`moment.${x.kind}`)} · {x.event.k==='pa'?`${x.event.i} / ${x.event.score.join('–')}`:''}</button></li>)}</ol>
 {m&&(!recorded?<p>{tx('reel.textOnly')}</p>:replay&&game&&<Suspense fallback={<p role="status">{tx('reel.loading')}</p>}><RecordedRelay key={`${m.gameId}:${m.play}`} league={replay} id={m.gameId} away={club(game.box.away)} home={club(game.box.home)} ours={false} initialPlay={m.play}/></Suspense>)}
 </div>;
}
function Relations({league,onPlayer}:{league:LeagueState;onPlayer?:(id:string)=>void}){
 const edges=useMemo(()=>clubRelations(league),[league]),players=Object.values(league.players).filter(p=>p.teamId===league.user!.teamId),[selected,setSelected]=useState(players[0]?.id??'');
 const lines=edges.filter(e=>e.a===selected||e.b===selected),name=(id:string)=>displayText(league.players[id]?.name??id),shown=lines.slice(0,6);
 return <div><h3>{tx('relations')}</h3><p class="muted">{tx('relations.help')}</p><label>{tx('relations.player')} <select value={selected} onChange={e=>setSelected(e.currentTarget.value)}>{players.map(p=><option value={p.id}>{displayText(p.name)}</option>)}</select></label>
 {!!shown.length&&<svg class="relation-map" viewBox="0 0 560 280" role="img" aria-label={tx('relations')}><circle cx="280" cy="140" r="34"/><text x="280" y="144" text-anchor="middle">{name(selected)}</text>{shown.map((e,i)=>{const a=i*Math.PI*2/shown.length,x=280+200*Math.cos(a),y=140+100*Math.sin(a),id=e.a===selected?e.b:e.a;return <g><line x1="280" y1="140" x2={x} y2={y}/><circle cx={x} cy={y} r="25"/><text x={x} y={y+4} text-anchor="middle">{name(id)}</text></g>;})}</svg>}
 {!lines.length&&<p>{tx('relations.none')}</p>}<ul>{lines.map(e=>{const id=e.a===selected?e.b:e.a;return <li><button type="button" class="link" onClick={()=>onPlayer?.(id)}>{name(id)}</button> · {tx(`tie.${e.tie}`)}</li>;})}</ul></div>;
}
