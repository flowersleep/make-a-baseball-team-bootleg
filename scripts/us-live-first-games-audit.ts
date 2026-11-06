/** Continue the legally opened production-derived state, never a synthetic
 * schedule/roster. Source-proposed user approvals are audit-only and logged. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {advanceUSProgression,type USProgressAction} from '../src/leagues/us/progression';
import {nextUSRecruitmentEvent} from '../src/leagues/us/recruitment-calendar';
import {nextUSPlayingMarketEvent} from '../src/leagues/us/playing-market-calendar';
import type {USPlayingState} from '../src/leagues/us/state';
const ref=JSON.parse(await fs.readFile('../audits/us-live-opening.json','utf8'));
assert.equal(ref.stop,'opened','The actual opening must complete before any game is audited.');
const source=path.join(ref.root,'opening-latest.mbtsave'),hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash(),store=createSaveFiles(ref.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts('opening-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
assert.ok(['preparation','regular'].includes(s.phase));
const root=path.resolve(`../audits/us-live-first-games-${Date.now()}`),output=createSaveFiles(root),steps:unknown[]=[];let failure:unknown=null,stop='limit';await fs.mkdir(root,{recursive:true});
try{
 for(let i=0;i<100;i++){
  if(s.season.scores.filter(g=>g.level==='MLB').length>=32){stop='first-two-major-dates-played';break;}
  let action:USProgressAction;const recruitment=s.recruitment?nextUSRecruitmentEvent(s.recruitment):null,market=nextUSPlayingMarketEvent(s);
  if(market?.kind==='blocked'){stop='required-market-procedure';break;}
  const review=Object.values(s.freeAgency?.assignmentReviews??{}).find(r=>r.clubId===s.userClub&&r.status==='review');
  if(review)action={type:'playingMarket',command:{kind:'approve',reviewId:review.id,major:review.plan.organizations.MLB}};
  else if(recruitment&&recruitment.date===s.date)action={type:'recruitment',sourceYear:recruitment.events[0]!.sourceYear,command:{kind:'advance'}};
  else action={type:'regular',days:1};
  const row={date:s.date,played:s.season.scores.length,action};steps.push(row);console.log(JSON.stringify(row));
  const next=advanceUSProgression(s,action);if(!('season'in next))throw Error('Unexpected phase');const errors:string[]=[];assert.ok(validUSGameState(next,e=>errors.push(String(e))),JSON.stringify(errors));
  if(next.date===s.date&&next.season.scores.length===s.season.scores.length&&JSON.stringify(next.freeAgency)===JSON.stringify(s.freeAgency)&&JSON.stringify(next.recruitment)===JSON.stringify(s.recruitment)){stop='no-progress';break;}
  s=next;
 }
}catch(e){stop='failed';failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};}
await output.writeParts('first-games',encodeJSONParts(makeUSSave(s)));const loaded=parseSaveValue(decodeJSONParts(await output.readParts('first-games') as unknown as JSONParts)).snapshot!.state as USPlayingState;
assert.deepEqual(loaded.season.scores,s.season.scores);assert.equal(await hash(),before);
const report={checkedAt:new Date().toISOString(),root,sourceRoot:ref.root,sourceSha256:before,sourceUnchanged:true,validationPassed:!failure,goalReached:stop==='first-two-major-dates-played',stop,date:s.date,phase:s.phase,games:s.season.scores.length,majorGames:s.season.scores.filter(g=>g.level==='MLB').length,steps,failure,fullSeasonClaim:false};
await fs.writeFile('../audits/us-live-first-games.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,steps:steps.length}));if(failure)process.exitCode=1;
