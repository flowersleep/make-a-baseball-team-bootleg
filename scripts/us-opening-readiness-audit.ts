/** Read-only production-checkpoint inspection. No vacancy is filled or consent granted. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {usOpeningAssignmentsBegin} from '../src/leagues/us/opening-calendar';
import {proposeUSOpeningRoster} from '../src/leagues/us/opening-roster-plan';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
const ref=JSON.parse(await fs.readFile('../audits/us-daily-market.json','utf8')),file=path.join(ref.root,'daily-market.mbtsave'),hash=async()=>createHash('sha256').update(await fs.readFile(file)).digest('hex'),before=await hash(),store=createSaveFiles(ref.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('daily-market') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
const clubs=s.clubs.map(c=>{const owned=s.personnel.rights[c.id]!,assigned=Object.values(s.winter!.organizations[c.id]!).flat();let proposal:string|unknown='notAttempted';if(owned.length===175){try{const p=proposeUSOpeningRoster(s,c.id);proposal={active:p.organizations.MLB.length,consents:p.actions.filter(a=>a.requires==='consent').length,waivers:p.actions.filter(a=>a.requires==='waivers').length}}catch(e){proposal=String(e)}}return {club:c.id,owned:owned.length,reserve:s.personnel.reserve40[c.id]!.length,unassigned:owned.filter(id=>!assigned.includes(id)),proposal}});
const report={checkedAt:new Date().toISOString(),source:file,sourceSha256:before,sourceUnchanged:await hash()===before,date:s.date,openingAssignmentsBegin:usOpeningAssignmentsBegin(s),jobs:pendingUSMarketRosterJobs(s),clubs};await fs.writeFile('../audits/us-opening-readiness.json',JSON.stringify(report,null,2));console.log(JSON.stringify({date:s.date,begin:report.openingAssignmentsBegin,jobs:report.jobs.length,short:clubs.filter(c=>c.owned!==175),failed:clubs.filter(c=>typeof c.proposal==='string'&&c.proposal!=='notAttempted'),sourceUnchanged:report.sourceUnchanged}));
