/* The takeover club cards (the user's mockup): how hard the job is from last season's finish, last season's record,
   the last five finishes with the title years filled, every title, the projected draft pick and a details fold.
   Records come from the shown history (real-history.ts), so a past start only knows the seasons before it. */
import {useState} from 'preact/hooks';
import {t, displayText} from '../../i18n';
import {shownTable, shownChampion} from '../../league/real-history';
import type {LeagueState} from '../../league/state';
import {money} from '../format';

const text=(key:string,vars?:Record<string,string|number>)=>t(`port.content.clubs.${key}` as Parameters<typeof t>[0],vars as never);

export type Difficulty='easy'|'normal'|'hard';

export interface ClubRecord {
  id:string; lastYear:number|null; rank:number|null; teams:number;
  w:number; l:number; t:number;
  recent:{year:number;rank:number|null;champion:boolean}[];
  titles:number[]; difficulty:Difficulty; pick:number|null;
  lastPlaceRun:number; rise:{from:number;to:number}|null;
}

/** What the card shows for one club, from the history the league has at the start. */
export function clubRecord(s:LeagueState,id:string):ClubRecord{
  const seasons=[...s.history].sort((a,b)=>a.year-b.year);
  const last=seasons.at(-1);
  const table=last?shownTable(last):[];
  const row=table.find(r=>r.teamId===id);
  const teams=table.length||s.teams.length;
  const rank=row?.rank??null;
  const recent=seasons.slice(-5).map(h=>({year:h.year,rank:shownTable(h).find(r=>r.teamId===id)?.rank??null,champion:shownChampion(h)===id}));
  const titles=seasons.filter(h=>shownChampion(h)===id).map(h=>h.year);
  const difficulty:Difficulty=rank===null?'normal':rank<=Math.ceil(teams/3)?'easy':rank>teams-Math.ceil(teams/3)?'hard':'normal';
  let lastPlaceRun=0;
  for(let i=recent.length-1;i>=0&&recent[i]!.rank===teams;i--)lastPlaceRun++;
  const prev=recent.at(-2)?.rank,now=recent.at(-1)?.rank;
  const rise=prev&&now&&prev-now>=4?{from:prev,to:now}:null;
  return {id,lastYear:last?.year??null,rank,teams,w:row?.w??0,l:row?.l??0,t:row?.t??0,recent,titles,difficulty,
    pick:rank===null?null:teams-rank+1,lastPlaceRun,rise};
}

export function TakeoverClubs({state,candidates,payroll,value,onChange,disabled}:{
  state:LeagueState; candidates:readonly string[]; payroll:(id:string)=>number;
  value:string; onChange:(id:string)=>void; disabled:boolean;
}){
  const [order,setOrder]=useState<'rank'|'weakest'>('rank');
  const [open,setOpen]=useState<string|null>(null);
  const records=candidates.map(id=>clubRecord(state,id));
  const sorted=[...records].sort((a,b)=>order==='rank'?(a.rank??99)-(b.rank??99):(b.rank??0)-(a.rank??0));
  const chooseOrder=(next:'rank'|'weakest')=>{setOrder(next);if(next==='weakest'&&sorted.length){const weakest=[...records].sort((a,b)=>(b.rank??0)-(a.rank??0))[0]!;onChange(weakest.id);}};
  return <div class="takeover-clubs">
    <div class="takeover-head">
      <p class="muted">{text('intro')}</p>
      <div class="segmented" role="group" aria-label={text('order')}>
        {(['rank','weakest'] as const).map(id=><button type="button" aria-pressed={order===id} disabled={disabled} onClick={()=>chooseOrder(id)}>{text(`order.${id}`)}</button>)}
      </div>
    </div>
    <div class="takeover-grid">
      {sorted.map(r=>{
        const team=state.teams.find(c=>c.id===r.id)!;
        const chosen=value===r.id,expanded=open===r.id;
        const lastTitle=r.titles.at(-1);
        return <article class={`club-card${chosen?' chosen':''}`} key={r.id}>
          <header><span class="club-swatch" style={{background:team.color}}/>
            <div><h4>{displayText(team.name)}</h4><p class="muted">{displayText(team.region)}</p></div>
            <span class={`club-difficulty ${r.difficulty}`}>{text(r.difficulty)}</span>
          </header>
          {r.lastYear!==null&&r.rank!==null&&<p class="club-last"><strong>{text('lastSeason',{year:r.lastYear,rank:r.rank})}</strong> <span>{text('record',{w:r.w,l:r.l,t:r.t})}</span></p>}
          {expanded?<dl class="club-detail">
            <div><dt>{t('port.content.start.payroll' as Parameters<typeof t>[0])}</dt><dd>{money(payroll(r.id))}</dd></div>
            <div><dt>{text('titles.heading')}</dt><dd>{r.titles.length?r.titles.join(', '):text('noTitle')}</dd></div>
            {lastTitle!==undefined&&r.lastYear!==null&&<div><dt>{text('sinceHeading')}</dt><dd>{text('since',{years:r.lastYear-lastTitle+1})}</dd></div>}
          </dl>:<>
            {r.recent.length>0&&<div class="club-recent"><span class="muted">{text('recent')}</span>
              <ol>{r.recent.map(y=><li class={y.champion?'won':''} title={String(y.year)}><small>{String(y.year).slice(-2)}</small><b>{y.rank??'-'}</b></li>)}</ol>
              {r.recent.some(y=>y.champion)&&<small class="muted">{text('filled')}</small>}
            </div>}
            {r.lastPlaceRun>=2?<p class="club-note">{text('lastPlaceRun',{n:r.lastPlaceRun})}</p>:r.rise?<p class="club-note">{text('rise',r.rise)}</p>:null}
            <p class="club-titles">{r.titles.length?<>{text('titles',{count:r.titles.length})} <span class="muted">{r.titles.slice(-4).join(', ')}</span></>:text('noTitle')}</p>
          </>}
          <footer>
            {r.pick!==null&&<span class="club-tag">{text('pick',{pick:r.pick})}</span>}
            <span class="club-actions">
              <button type="button" disabled={disabled} aria-expanded={expanded} onClick={()=>setOpen(expanded?null:r.id)}>{text(expanded?'fold':'details')}</button>
              <button type="button" class={chosen?'primary':''} aria-pressed={chosen} disabled={disabled} onClick={()=>onChange(r.id)}>{text(chosen?'chosen':'choose')}</button>
            </span>
          </footer>
        </article>;
      })}
    </div>
  </div>;
}
