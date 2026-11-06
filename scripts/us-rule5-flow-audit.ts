/** Test-profile continuation; explicit test user choices are not CPU policy. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {chooseExpansionOrder,automaticProtection,nextExpansionClub,availableExpansionPlayers} from '../src/leagues/us/expansion-session';
import {pickUSLiveExpansion,completeUSLiveExpansion} from '../src/leagues/us/live-expansion';
import {keepValue} from '../src/league/players';
import {nextUSRule5Club} from '../src/leagues/us/rule5-session';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-recruitment.json','utf8')),store=createSaveFiles(receipt.root),input=process.argv[2]??'winter-market';
let s=parseSaveValue(decodeJSONParts(await store.readParts(input) as unknown as JSONParts)).snapshot!.state as USGameState;
const events:unknown[]=[];let error:string|undefined;
try{
 for(let n=0;n<350;n++){
  if(s.phase==='offseason'){
   const e=nextUSWinterEvent(s);events.push({date:s.date,event:e});console.log(JSON.stringify(events.at(-1)));
   if(!e||e.kind==='yearSettlement')break;
   if(e.kind==='qoResponse'&&s.date===e.date)await store.writeParts('rule5-before-filing',encodeJSONParts(makeUSSave(s)));
   if(e.kind==='rule5Protection'&&s.date===e.date&&!s.winter!.rule5!.filed.includes(s.userClub)){
    const current=s;s=advanceUSWinterAction(s,{type:'winter',command:'rule5File',ids:Object.values(s.winter!.rule5!.candidates).filter(p=>p.clubId===current.userClub&&!current.personnel.reserve40[current.userClub]!.includes(p.id)&&p.eligible===true).sort((a,b)=>keepValue(current.personnel.players[b.id]!,current.year+1)-keepValue(current.personnel.players[a.id]!,current.year+1)).slice(0,38).map(p=>p.id)});
   }else if(s.winter?.rule5&&nextUSRule5Club(s.winter.rule5)===s.userClub){
    if(!process.argv.includes('--finish')){await store.writeParts('rule5-user-turn',encodeJSONParts(makeUSSave(s)));break;}
    s=advanceUSWinterAction(s,{type:'winter',command:'rule5Pass'});
   }else s=advanceUSWinterAction(s,{type:'winter',command:'advance'},p=>console.log(JSON.stringify({market:p})));
  }else if(s.phase==='expansion'){
   if(!s.expansion.orderChoice)s={...s,expansion:chooseExpansionOrder(s.expansion,s.expansion.coinWinner,'first')};
   if(s.expansion.draft.phase==='protection')s={...s,expansion:automaticProtection(s.expansion,s.personnel)};
   if(s.expansion.draft.phase==='picking'){
    const current=s,p=availableExpansionPlayers(s.expansion).sort((a,b)=>keepValue(current.personnel.players[b.id]!,current.expansion.year)-keepValue(current.personnel.players[a.id]!,current.expansion.year)||a.id.localeCompare(b.id,'en'))[0]!;
    s=pickUSLiveExpansion(s,nextExpansionClub(s.expansion)!,p.id);
   }
   if(s.expansion.draft.phase==='complete')s=completeUSLiveExpansion(s);
  }else throw Error('Unexpected phase');
  makeUSSave(s);
  if(s.phase==='offseason'&&['2026-11-18','2026-11-22','2026-12-06'].includes(s.date)&&events.at(-1)&&n%2===0)await store.writeParts('rule5-flow',encodeJSONParts(makeUSSave(s)));
 }
}catch(e){error=String(e instanceof Error?e.stack:e);console.error(error)}
await store.writeParts('rule5-flow',encodeJSONParts(makeUSSave(s)));
const report={date:s.date,phase:s.phase,error,events,root:receipt.root,rule5:s.winter?.rule5?{stage:s.winter.rule5.stage,filed:s.winter.rule5.filed.length,picks:s.winter.rule5.picks}:null};
await fs.writeFile('../audits/us-rule5-flow.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(error)process.exitCode=1;
