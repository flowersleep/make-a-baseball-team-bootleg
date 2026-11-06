/** Production-derived live season. Explicit source-based user choices below
 * apply ONLY to this isolated audit copy; never to a personal game save. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {advanceUSProgression,type USProgressAction} from '../src/leagues/us/progression';
import {nextUSRecruitmentEvent} from '../src/leagues/us/recruitment-calendar';
import {chooseUSSourceDraftProspect} from '../src/leagues/us/recruitment-actions';
import {chooseUSRecruitmentPlacement} from '../src/leagues/us/recruitment-transactions';
import {nextUSPlayingMarketEvent} from '../src/leagues/us/playing-market-calendar';
import {captureUSQualification} from '../src/leagues/us/qualification';
import {usCashBalance} from '../src/leagues/us/cash-ledger';
import {usSeasonData,usSeasonView,type USGameState} from '../src/leagues/us/state';
const ref=process.env.US_SEASON_SOURCE_ROOT?{root:path.resolve(process.env.US_SEASON_SOURCE_ROOT)}:JSON.parse(await fs.readFile('../audits/us-live-first-games.json','utf8'));
const slot=process.env.US_SEASON_SOURCE_SLOT??'first-games',source=path.join(ref.root,slot+'.mbtsave'),hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
let s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts(slot) as unknown as JSONParts)).snapshot!.state as USGameState;
assert.ok('season'in s);
const root=path.resolve(process.env.US_SEASON_OUTPUT_ROOT??`../audits/us-live-full-season-${Date.now()}`),store=createSaveFiles(root),steps:unknown[]=[];await fs.mkdir(root,{recursive:!process.env.US_SEASON_OUTPUT_ROOT});
let stop='limit',failure:unknown=null,month=s.date?.slice(0,7);const deferred=new Set<string>();let preferredSigning:string|undefined;
const persist=async()=>store.writeParts('season-latest',encodeJSONParts(makeUSSave(s)));
try{
 for(let i=0;i<1500&&'season'in s;i++){
  const recruitment=s.recruitment?nextUSRecruitmentEvent(s.recruitment):null,market=nextUSPlayingMarketEvent(s);
  const review=Object.values(s.freeAgency?.assignmentReviews??{}).find(r=>r.clubId===s.userClub&&r.status==='review');
  let action:USProgressAction;
  if(review)action={type:'playingMarket',command:{kind:'approve',reviewId:review.id,major:review.plan.organizations.MLB}};
  else if(market?.kind==='blocked'){stop='required-market-procedure';break;}
  else if(recruitment&&recruitment.date===s.date){
   const sourceYear=recruitment.events[0]!.sourceYear,d=s.recruitment!.years[sourceYear]!.draft,slot=d?.slots[d.next];
   const unsigned=d&&[...Object.values(d.talks)].sort((a,b)=>Number(b.playerId===preferredSigning)-Number(a.playerId===preferredSigning)).find(t=>{
    if(!['selected','counter','accepted'].includes(t.status)||d.slots.find(x=>x.id===t.slotId)?.clubId!==s.userClub)return false;
    if(t.status!=='accepted')return true;
    const plan=chooseUSRecruitmentPlacement(s as any,s.userClub,d.prospects[t.playerId]!.player),cash=usCashBalance(s.records!.budget!.cash,s.userClub);
    if(plan&&cash>=(t.acceptedUSD??t.askUSD)+plan.releaseUSD)return true;
    if(!deferred.has(t.playerId)){deferred.add(t.playerId);steps.push({date:s.date,auditChoice:'leaveUnsignedWithoutLegalValueImprovementOrCash',id:t.playerId});}
    return false;
   });
   if(unsigned&&unsigned.status==='accepted'){
    const plan=chooseUSRecruitmentPlacement(s,s.userClub,d!.prospects[unsigned.playerId]!.player);
    if(!plan){stop='audit-user-roster-choice';break;}
    preferredSigning=plan.releaseId?unsigned.playerId:undefined;
    action=plan.releaseId?{type:'recruitment',sourceYear,command:{kind:'minorRelease',id:plan.releaseId}}:{type:'recruitment',sourceYear,command:{kind:'draftSign',id:unsigned.playerId}};
   }else if(unsigned)action={type:'recruitment',sourceYear,command:{kind:'draftOffer',id:unsigned.playerId,bonusUSD:unsigned.askUSD}};
   else if(slot?.date===s.date&&slot.clubId===s.userClub)action={type:'recruitment',sourceYear,command:{kind:'pick',id:chooseUSSourceDraftProspect(s,d!,s.userClub)}};
   else action={type:'recruitment',sourceYear,command:{kind:'advance'}};
  }else if(s.season.next<s.season.schedule.length)action={type:'regular',days:7};
  else if(!s.season.postseason){const season=usSeasonView(s);captureUSQualification(season,`${s.year}-07-17`);s.season=usSeasonData(season);action={type:'startPostseason'};}
  else if(!s.season.postseason.champion)action={type:'postseason',games:10};
  else action={type:'closeSeason'};
  const row={date:s.date,games:s.season.next,postseason:s.season.postseason?.scores.length??0,action};steps.push(row);console.log(JSON.stringify(row));
  const next=advanceUSProgression(s,action),errors:string[]=[];assert.ok(validUSGameState(next,e=>errors.push(String(e))),JSON.stringify(errors));
  if(next.date===s.date&&'season'in next&&next.season.next===s.season.next&&next.season.postseason?.scores.length===s.season.postseason?.scores.length&&JSON.stringify(next.freeAgency)===JSON.stringify(s.freeAgency)&&JSON.stringify(next.recruitment)===JSON.stringify(s.recruitment)&&action.type!=='startPostseason'){stop='no-progress';break;}
  s=next;
  if(month!==s.date?.slice(0,7)){month=s.date?.slice(0,7);await persist();}
 }
 if(s.phase==='offseason')stop='season-closed';
}catch(e){stop='failed';failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};}
await persist();const loaded=parseSaveValue(decodeJSONParts(await store.readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USGameState;assert.equal(loaded.date,s.date);assert.equal(loaded.phase,s.phase);assert.equal(await hash(),before);
const season='season'in s?s.season:s.phase==='offseason'?s.closingSeason:null;
const report={checkedAt:new Date().toISOString(),root,sourceRoot:ref.root,sourceSha256:before,sourceUnchanged:true,stop,phase:s.phase,date:s.date,validationPassed:!failure,goalReached:stop==='season-closed',games:season?.next,scheduled:season?.schedule.length,majorGames:season?.scores.filter(g=>g.level==='MLB').length,majorPostseason:season?.postseason?.scores.length,minorPostseason:Object.fromEntries(Object.entries(season?.minorPostseasons??{}).map(([k,v])=>[k,{games:v.scores.length,champion:v.champion}])),failure,steps,required:'season'in s?{market:nextUSPlayingMarketEvent(s),jobs:Object.values(s.freeAgency?.rosterJobs??{}).filter(j=>!['complete','assignmentReady'].includes(j.stage)),reviews:Object.values(s.freeAgency?.assignmentReviews??{}).filter(r=>!['signed','withdrawn'].includes(r.status)).map(r=>({id:r.id,club:r.clubId,player:r.playerId,status:r.status,blocked:r.blocked})),marketBlocks:s.freeAgency?.marketBlocks}:null,automatedUserChoices:'Isolated audit: source draft ranking, asked bonus, RC1 legal release proposal and source active roster review. No user-save changes.',releaseComplete:false};
await fs.writeFile(process.env.US_SEASON_REPORT_PATH??'../audits/us-live-full-season.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,steps:steps.length,required:report.required}));if(failure)process.exitCode=1;
