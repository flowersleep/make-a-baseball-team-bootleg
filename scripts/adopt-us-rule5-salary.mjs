import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8')),id='rule5ReturnSalaryAllocation';
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!==id);
if(!d.resolvedQuestions.some(q=>q.id===id))d.resolvedQuestions.push({id,answer:'R-pay',adoptedOn:'2026-10-29',source:'Actual human answer to call_8b256ed58bd0475587f6ec118fdc1aa7 item0',policy:'Preserve player total contractual base salary. Starting on the actual return date, split the original-club baseline and returning-club excess by observed assignment and approved P-pay calendar. Annual baselines use actual applicable paid days; weekly baselines use existing T0. Bonuses and return consideration stay separate. Missing historical contract or actual salary evidence is not estimated.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
const p='../../outputs/미국형-설정제안-20261028/룰5-반환급여.html';let h=await fs.readFile(p,'utf8');
h=h.replace('상태: 미확정 제안.','상태: 2026년 10월 29일 R-pay 채택.').replace('Status: unadopted proposal.','Status: R-pay adopted October 29, 2026.').replace('状態：未確定の提案。','状態：2026年10月29日にR-payを採用。');await fs.writeFile(p,h);
