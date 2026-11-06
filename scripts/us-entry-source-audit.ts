/** Read-only source-pool demographics for a proposal; not an adopted US acquisition model. */
import fs from 'node:fs';
import {developmentClass} from '../src/leagues/us/player-supply';
import {ageOn} from '../src/model/player';
const counts:Record<string,number>={},ages:Record<string,number>={};
let players=0;
for(let batch=0;batch<10;batch++)for(const p of developmentClass('us-entry-proposal',2025,batch)){
 players++;const category=p.origin.entryCategory??'missing';counts[category]=(counts[category]??0)+1;
 const age=ageOn(p.birthday,'2026-07-15');ages[age]=(ages[age]??0)+1;
}
const report={scope:'Ten original generated classes, read-only proposal evidence; not US demographic targets.',players,categories:counts,ages};
fs.writeFileSync('../audits/us-entry-source-pool.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
