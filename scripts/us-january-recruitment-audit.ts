import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
const receipt=JSON.parse(await fs.readFile('../audits/us-year-settlement.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts(process.argv[2]??'winter-settled') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
let error:string|undefined;const events:unknown[]=[];let lastValid=s;
try{
 for(let i=0;i<120;i++){
  const y=s.recruitment?.years[s.year+1];if(process.argv.includes('--close-market')?s.offseason.stage==='complete':y?.internationalNegotiations?.completed.length)break;
  const event=nextUSWinterEvent(s);if(!event)throw Error('Missing next January event');events.push(event);console.log(JSON.stringify({date:s.date,event}));
  s=advanceUSWinterAction(s,{type:'winter',command:'advance'},p=>console.log(JSON.stringify(p))) as typeof s;
  const errors:string[]=[];
  if(!validUSGameState(s as unknown,e=>errors.push(String(e instanceof Error?e.stack:e)))){
   await fs.writeFile('../audits/us-market-invalid-diagnostic.json',JSON.stringify({date:s.date,errors,offseason:{stage:s.offseason.stage,major:{round:s.offseason.market?.round,closed:s.offseason.market?.closed},minor:{round:s.offseason.minorMarket?.round,closed:s.offseason.minorMarket?.closed},pendingMinor:s.offseason.pendingMinorFreeAgents.length}},null,2));
   throw Error(`Invalid save: ${errors.join('\n')}`);
  }
  lastValid=s;
 }
 const y=s.recruitment?.years[s.year+1];if(!y?.internationalNegotiations?.completed.length||y.draft)throw Error('January did not open independently');
}catch(e){error=String(e instanceof Error?e.stack:e);console.error(error);}
await store.writeParts(error?'winter-market-last-valid':process.argv.includes('--close-market')?'winter-complete':'winter-january',encodeJSONParts(makeUSSave(lastValid)));
const y=s.recruitment?.years[s.year+1],report={root:receipt.root,date:s.date,error,events,year:y?.year,prospects:Object.keys(y?.international?.prospects??{}).length,signings:Object.keys(y?.international?.signed??{}).length,rounds:y?.internationalNegotiations?.completed,draftCreated:!!y?.draft};
await fs.writeFile(process.argv.includes('--close-market')?'../audits/us-market-complete.json':'../audits/us-january-recruitment.json',JSON.stringify({...report,marketStage:s.offseason.stage},null,2));console.log(JSON.stringify(report));if(error)process.exitCode=1;
