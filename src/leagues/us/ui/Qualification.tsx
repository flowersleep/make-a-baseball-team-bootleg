import {useState} from 'preact/hooks';
import {t} from '../../../i18n';
import type {USSeason} from '../season';
import {US_RULES} from '../rules';

export function USQualificationView({season,busy,names,onResolve}:{season:USSeason;busy:boolean;names:(id:string)=>string;onResolve:(date:string)=>void}){
 const [afterBreak,setAfterBreak]=useState(`${season.year}-07-17`);
 const ready=season.next===season.schedule.length&&season.clubs.filter(c=>!season.majorParticipants||season.majorParticipants.includes(c.id)).every(c=>season.scores.filter(s=>s.level==='MLB'&&(s.home===c.id||s.away===c.id)).length===US_RULES.major.games);
 const saved=season.qualification;
 if(!ready&&!saved)return null;
 return <section class="us-expansion"><h2>{t('port.us.playoffs.title')}</h2>
  {!saved?<><p>{t('port.us.playoffs.dateHelp')}</p><div class="actions"><label>{t('port.us.playoffs.afterBreak')} <input type="date" value={afterBreak} disabled={busy} onInput={e=>setAfterBreak(e.currentTarget.value)}/></label><button type="button" disabled={busy||!afterBreak} onClick={()=>onResolve(afterBreak)}>{t('port.us.playoffs.resolve')}</button></div></>:<>
   <div class="us-setup-grid">{saved.leagues.map(side=><section key={side.league}><h3>{t(side.league==='A'?'port.us.setup.leagueA':'port.us.setup.leagueB')}</h3><ol>{side.seeds.map((id,index)=><li key={id}>{names(id)} <span class="muted">({t(index<2?'port.us.playoffs.bye':index===2?'port.us.playoffs.division':'port.us.playoffs.wildCard')})</span></li>)}</ol></section>)}</div>
   {saved.leagues.flatMap(side=>side.decisions).flatMap(decision=>decision.status==='resolved'&&decision.draw?[decision.draw]:[]).map(draw=><p key={draw.seed}>{t('port.us.playoffs.draw',{clubs:draw.candidates.map(names).join(', '),winner:names(draw.winner)})}</p>)}
   <p class="muted">{t('port.us.playoffs.saved')}</p>
  </>}
 </section>;
}
