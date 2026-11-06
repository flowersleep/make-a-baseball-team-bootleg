import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8'));
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!=='incomingFAAssignment');
if(!d.resolvedQuestions.some(q=>q.id==='incomingFAAssignment'))d.resolvedQuestions.push({id:'incomingFAAssignment',answer:'A-legal',adoptedOn:'2026-10-29',source:'Actual user answer to call_3c2ab58c4b2a4a4f94eca0591526c8b8',policy:'Retain the existing evaluated active proposal. Withdraw only the CPU bid when the incoming Major FA cannot receive an active or immediately legal minor assignment. Preserve other bidders. Users choose a legal roster or withdraw. Existing-player consent, waivers, guarantees and A-fit remain unchanged.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
await import('./write-us-arrival-contract-proposal.mjs');
