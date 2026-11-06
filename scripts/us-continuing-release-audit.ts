/** Read-only classification of actual dated release evidence. */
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
const releases=(s.season.rosterTransactions?.releasedObligations??[]).filter(r=>r.contract.kind==='major'&&r.contract.majorSalaryGuaranteed&&r.contract.salaries.some(y=>y.year>s.year));
const rows=releases.map(r=>({id:r.id,playerId:r.playerId,club:r.clubId,date:r.date,amountUSD:r.amountUSD,settlementReceiptId:r.settlementReceiptId,signedOn:r.contract.signedOn,previousTerms:r.contract.previousTerms?.length??0,salaries:r.contract.salaries,currentContract:s.personnel.contracts[r.playerId]?.kind,pay:s.season.liveAdministration!.payroll.players[r.playerId]?.map(p=>({from:p.from,through:p.through,employment:p.employment,guaranteed:p.majorSalaryGuaranteed,kind:p.contractKind}))}));
const report={checkedAt:new Date().toISOString(),sourceSha256:before,sourceUnchanged:before===await hash(),rows};await fs.writeFile(process.argv[2]!,JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
