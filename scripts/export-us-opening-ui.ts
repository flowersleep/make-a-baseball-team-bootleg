/** Read-only production checkpoint export. No assignment or native save mutation. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {prepareUSOpeningSession} from '../src/leagues/us/opening-roster-session';
const receipt=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),store=createSaveFiles(receipt.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('winter-complete') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
prepareUSOpeningSession(s);
const ids=s.personnel.rights[s.userClub]!,keep=(map:Record<string,unknown>)=>Object.fromEntries(ids.map(id=>[id,map[id]]));
const ui={phase:s.phase,date:s.date,year:s.year,seed:s.seed,clubs:s.clubs,setup:s.setup,userClub:s.userClub,offseason:{stage:s.offseason.stage},winter:{opening:{...s.winter!.opening,plans:{[s.userClub]:s.winter!.opening!.plans[s.userClub]}}},personnel:{players:keep(s.personnel.players),identities:keep(s.personnel.identities),rights:s.personnel.rights,reserve40:{[s.userClub]:s.personnel.reserve40[s.userClub]}}};
await fs.writeFile('../audits/us-opening-ui-review.json',JSON.stringify(ui));console.log(JSON.stringify({date:s.date,stage:s.winter!.opening!.stage,players:ids.length,scope:'component-only; proposal reviewed before assignment date'}));
