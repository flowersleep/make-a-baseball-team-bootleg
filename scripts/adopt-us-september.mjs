import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8')),id='septemberReserveSelection';
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!==id);
if(!d.resolvedQuestions.some(q=>q.id===id))d.resolvedQuestions.push({id,answer:'S-current',adoptedOn:'2026-10-29',source:'Actual human answer to call_beff13d5fa97480a8a3d3dd6d5974d4a item0',policy:'If existing40 players cannot form the September28, CPU may use a vacant40 place for an existing non40 Minor player in the needed role, ordered by source currentValue then player ID. Execute actual Major UPC selection and recall after budget/player-rights/affiliate checks. User chooses own added player directly. No new player, forced DFA or budget exception.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
const p='../../outputs/미국형-설정제안-20261028/9월-추가등록.html';let h=await fs.readFile(p,'utf8');
h=h.replace('미확정 제안입니다.','2026년 10월 29일 S-current를 채택했습니다. S-keep은 미채택입니다.').replace('Not adopted.','S-current adopted October 29, 2026; S-keep is unadopted.').replace('未確定の提案です。','2026年10月29日にS-currentを採用しました。S-keepは未採用です。');await fs.writeFile(p,h);
