import {t,displayText} from '../i18n';
import {clubStanding} from '../league/club-standing';
import {jobsBlocked} from '../league/club-jobs';
import type {LeagueState} from '../league/state';
import type {Action} from '../league/actions';
import {MonoGlyph} from './MonoGlyph';
const key=(s:string)=>`port.content.jobs.${s}` as Parameters<typeof t>[0];
export function ClubCareer({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 const u=league.user!,standing=clubStanding(league),book=u.jobOffers?.year===league.year?u.jobOffers:undefined;
 return <section class="club-career">
  <h3>{t(key('title'))}</h3><p class="muted small">{t(key('intro'))}</p>
  <div class="city-summary sheet-box">
   {standing.board!==null&&<p>{t(key('board'),{n:Math.round(standing.board)})}</p>}
   <p>{t(key('fans'),{n:Math.round(standing.fans)})}</p><p>{t(key('industry'),{n:Math.round(standing.industry)})}</p>
  </div>
  <p class="small muted">{t(key('activity'))}</p>
  <h4>{t(key('winter'))}</h4>
  <p class="small">{t(key('timing'))}</p>
  {!book?.offers.length&&<p class="muted">{t(key(jobsBlocked(league)?'blocked':'none'))}</p>}
  <div class="city-project-grid content-grid">{book?.offers.map(offer=>{
   const club=league.teams.find(team=>team.id===offer.club)!;
   return <article class={`city-project content-card${offer.answer==='accept'?' is-active':''}`} key={offer.club} data-job-club={offer.club}>
    <div class="content-card-head"><MonoGlyph name="briefcase"/><h4>{displayText(club.name)}</h4><span class="card-tag">{t(key('term'),{years:offer.years})}</span></div><p>{t(key(`why.${offer.why}`))}</p>
    <p class="small muted">{t(key('inherit'))}</p>
    {offer.answer?<p role="status">{t(key(`answer.${offer.answer}`),{year:league.year+1})}</p>:<div class="row-actions card-actions">
     {(['accept','decline','leak'] as const).map(choice=><button disabled={jobsBlocked(league)||league.phase!=='offseason'||!!book.accepted} onClick={()=>act({kind:'jobOffer',club:offer.club,choice})}>{t(key(choice))}</button>)}
    </div>}
   </article>;
  })}</div>
 </section>;
}
