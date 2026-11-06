import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {chooseUSCPUDesignationCandidate,chooseUSAssignmentResponse} from '../src/leagues/us/assignment-decisions';
import {serviceTotal} from '../src/leagues/us/service-history';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-flow.json','utf8')),store=createSaveFiles(receipt.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('winter-flow') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
for(const b of s.winter!.marketBlocks??[]){
 const active=s.winter!.organizations[b.clubId]!.MLB,candidate=chooseUSCPUDesignationCandidate(s.year+1,s.personnel.players[b.id]!,s.personnel.reserve40[b.clubId]!.map(id=>s.personnel.players[id]!),active);
 const career=candidate?s.personnel.careers[candidate]!:null,service=career?serviceTotal(career.service).total:0,c=candidate?s.personnel.contracts[candidate]!:null;
 console.log(JSON.stringify({block:b,candidate,service,contract:c,decision:c?chooseUSAssignmentResponse(s.seed,s.year+1,s.personnel.players[candidate!]!,active.map(id=>s.personnel.players[id]!),{receiptId:'inspection-only',retainedSalaryUSD:c.salaries.filter(r=>r.year>s.year).reduce((sum,r)=>sum+r.majorUSD,0),electionReceivableUSD:0,mayRefuse:service>=860,mayElectFreeAgency:service>=516}):null}));
}
