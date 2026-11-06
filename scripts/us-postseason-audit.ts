import fs from 'node:fs';
import {postseasonFixture} from './us-postseason-fixture';
import {createUSMajorPostseason,autoSubmitUSPostseasonRosters,nextUSMajorPostseasonGame,checkUSMajorPostseason} from '../src/leagues/us/postseason-flow';
const reports=[];
for(const count of [30,32] as const){
 const {s,eligibility}=postseasonFixture(count),regular=JSON.stringify(s);let post=createUSMajorPostseason(s,eligibility),resumed=false,defensiveTrace=false;
 while(!post.champion){
  autoSubmitUSPostseasonRosters(post,s);
  if(!resumed&&post.scores.length===7){
   const copy=JSON.parse(JSON.stringify(post)),a=nextUSMajorPostseasonGame(structuredClone(post),s,0.5,true),b=nextUSMajorPostseasonGame(copy,s,0.5,true);
   if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('Postseason JSON resume differs');resumed=true;
  }
  const result:NonNullable<ReturnType<typeof nextUSMajorPostseasonGame>>=nextUSMajorPostseasonGame(post,s,0.5,!defensiveTrace)!;defensiveTrace ||= result.log.some(e=>!!e.trace?.play?.defense.length);
 }
 if(!checkUSMajorPostseason(post,s)||JSON.stringify(s)!==regular||!resumed||!defensiveTrace)throw new Error('Postseason invariant failed');
 reports.push({clubs:count,games:post.scores.length,series:post.series.length,champion:post.champion,resumed,defensiveTrace,regularUntouched:true,homeDecision:post.worldHomeDecision,results:post.scores});
 console.log(JSON.stringify({clubs:count,games:post.scores.length,champion:post.champion}));
}
fs.writeFileSync('../audits/us-postseason-integration.json',JSON.stringify({kind:'Synthetic regular qualification; actual source engine postseason',passed:true,reports},null,2)+'\n');
