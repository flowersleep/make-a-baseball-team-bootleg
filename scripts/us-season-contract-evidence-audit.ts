import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USPlayingState} from '../src/leagues/us/state';
const ref=JSON.parse(await fs.readFile('../audits/us-live-full-season.json','utf8')),file=path.join(ref.root,'season-latest.mbtsave');
const hash=async()=>createHash('sha256').update(await fs.readFile(file)).digest('hex'),before=await hash();
const s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
const ledger=s.season.liveAdministration!.payroll,evidence=ledger.contractEvidence!;
const changed=Object.entries(evidence.players).flatMap(([id,rows])=>{
 const major=rows.filter(r=>r.contract?.kind==='major');if(!major.length)return [];
 const clubs=[...new Set(major.map(r=>r.contract!.clubId))],terms=[...new Set(major.map(r=>JSON.stringify({...r.contract,clubId:undefined})))],current=s.personnel.contracts[id];
 return clubs.length>1||terms.length>1||!current||current.kind!=='major'?[{id,clubs,terms:terms.length,currentClub:current?.clubId??null,guaranteed:major.some(r=>r.contract!.majorSalaryGuaranteed),intervals:major.map(r=>({from:r.from,through:r.through,club:r.contract!.clubId,signedOn:r.contract!.signedOn,guaranteed:r.contract!.majorSalaryGuaranteed}))}]:[];
});
const report={checkedAt:new Date().toISOString(),source:ref.root,sourceSha256:before,sourceUnchanged:before===await hash(),date:s.date,evidenceFrom:evidence.from,evidenceThrough:evidence.through,observedPlayers:Object.keys(evidence.players).length,changedMajorContracts:changed.length,changed,releaseComplete:false};
await fs.writeFile('../audits/us-season-contract-evidence.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,changed:changed.slice(0,5)}));
