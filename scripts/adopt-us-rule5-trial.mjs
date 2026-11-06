import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8')),id='rule5TrialCalendar';
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!==id);
if(!d.resolvedQuestions.some(q=>q.id===id))d.resolvedQuestions.push({id,answer:'T-camp',adoptedOn:'2026-10-29',source:'Actual human answer to call_e8f388c2fb98401fa6bac91b2b1537b6 item0',policy:'Record actual dated Rule5 Major preparation attendance from33days before opening. Require15 observed trial days before return procedures. No retroactive attendance inferred for older saves. No exhibition statistics, Major service or additional growth. Existing contracts/payroll and formal waiver/return procedures remain.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
const p='../../outputs/미국형-설정제안-20261028/룰5-시험기간.html';let h=await fs.readFile(p,'utf8');
h=h.replace('이 두 시험 기간 안은 아직 미확정입니다.','2026년 10월 29일 T-camp를 채택했습니다. T-active는 미채택 비교안입니다.').replace('Neither trial option is adopted yet.','T-camp was adopted on October 29, 2026. T-active remains unadopted.').replace('試用期間の両案は未確定です。','2026年10月29日にT-campを採用しました。T-activeは未採用です。');await fs.writeFile(p,h);
