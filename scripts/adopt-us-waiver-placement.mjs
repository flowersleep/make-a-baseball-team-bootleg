import fs from 'node:fs/promises';
const f='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(f,'utf8')),id='waiverReceivingPlacement';
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!==id);
if(!d.resolvedQuestions.some(q=>q.id===id))d.resolvedQuestions.push({id,answer:'W-legal',adoptedOn:'2026-10-29',source:'Actual human answer to call_f37d224f4e6a47f5b980917e733e05b1 item0',policy:'Preserve original CPU claim value and budget checks, then claim only when the complete receiving-roster proposal can execute immediately with existing consent, waiver records and ordinary options. Users select the receiving active roster explicitly. Claim, assignments and50000USD transfer are atomic. No new consent or waiver clearance is implied.'});
await fs.writeFile(f,JSON.stringify(d,null,2)+'\n');
const p='../../outputs/미국형-설정제안-20261028/웨이버-청구와-배치.html';let html=await fs.readFile(p,'utf8');
html=html.replace('이 비교안은 아직 채택되지 않았습니다.','2026년 10월 29일 W-legal을 채택했습니다. W-active는 미채택 비교안입니다.').replace('Neither option is adopted yet.','W-legal was adopted on October 29, 2026. W-active remains unadopted.').replace('まだ未採用の比較案です。','2026年10月29日にW-legalを採用しました。W-activeは未採用です。');
await fs.writeFile(p,html);
