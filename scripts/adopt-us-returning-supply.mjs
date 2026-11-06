import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8'));
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!=='returningDraftSupply');
if(!d.resolvedQuestions.some(q=>q.id==='returningDraftSupply'))d.resolvedQuestions.push({id:'returningDraftSupply',answer:'N-new',adoptedOn:'2026-10-29',source:'Actual human answer to call_d1fdfda76e4e4dffab6feb64237a1a62 item1',policy:'Generate the approved DG1 new domestic class of at least1.5 times actual selections, then append eligible unsigned returning candidates. Preserve prior identities, abilities, Q-rem academic records and signed/exclusive-right exclusions.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
const p='../../outputs/미국형-설정제안-20261028/재참가-후보와-신규공급.html';let html=await fs.readFile(p,'utf8');
const messages={ko:'2026년 10월 29일 N-new를 채택했습니다. 신규 후보 1.5배 이상에 자격 있는 미계약 재참가 선수를 추가합니다. N-total은 미채택입니다.',en:'N-new was adopted on October 29, 2026: at least 1.5 times the picks in new candidates, plus eligible unsigned returnees. N-total is unadopted.',ja:'2026年10月29日にN-newを採用しました。新規候補を指名数の1.5倍以上生成し、資格を満たす未契約の再参加選手を追加します。N-totalは未採用です。'};
if(!html.includes('data-adopted="N-new"'))html=html.replace(/(<article lang="(ko|en|ja)"[^>]*>)/g,(all,start,l)=>`${start}<p data-adopted="N-new">${messages[l]}</p>`);
await fs.writeFile(p,html);console.log('N-new recorded; existing saves unchanged.');
