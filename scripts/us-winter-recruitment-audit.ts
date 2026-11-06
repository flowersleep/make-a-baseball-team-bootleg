import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import type {USGameState} from '../src/leagues/us/state';
import {moveUSWinterClockBefore,validateUSLiveWinter} from '../src/leagues/us/live-winter';
import {nextUSRecruitmentEvent} from '../src/leagues/us/recruitment-calendar';
import {advanceUSWinterRecruitment} from '../src/leagues/us/winter-recruitment';
import {openUSLiveMarkets} from '../src/leagues/us/live-market-opening';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-opening.json','utf8')),store=createSaveFiles(receipt.root);
let state=parseSaveValue(decodeJSONParts(await store.readParts('winter-qo') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
let n=0;while(true){const event=nextUSRecruitmentEvent(state.recruitment!);if(!event||event.date>state.winter!.calendar.marketOpens)break;if(++n>10)throw Error('Repeated event');state=moveUSWinterClockBefore(state,event.date);state=advanceUSWinterRecruitment(state,{type:'recruitment',sourceYear:event.events[0]!.sourceYear,command:{kind:'advance'}});validateUSLiveWinter(state)}
state=openUSLiveMarkets(state);validateUSLiveWinter(state);await store.writeParts('winter-market',encodeJSONParts(makeUSSave(state)));
const report={passed:true,date:state.date,stage:state.offseason.stage,majorCandidates:state.offseason.market!.order.length,minorCandidates:state.offseason.minorMarket!.order.length,recruitmentEvents:n,root:receipt.root};
await fs.writeFile('../audits/us-winter-recruitment.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
