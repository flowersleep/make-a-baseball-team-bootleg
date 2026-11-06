import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8'));
for(const [id,answer,source,policy] of [
 ['openingVacancyRecruitment','V-depth','call_d614550c2d9d4a09a97b29e43ec6d469 item0','CPU clubs below175 review existing unsigned Minor FAs by source keepValue, retaining original offer ratios, waiting days, budgets and legal contracts. Concurrent depth bids are limited to actual vacancies. User chooses directly. No new players or forced signatures.'],
 ['rule5ReturnAcceptance','R-return-value','call_d1fdfda76e4e4dffab6feb64237a1a62 item2','CPU original clubs accept Rule5 returns when the budget and RC1 capacity permit, including legal release of lower keepValue non40 Minor players. User clubs choose directly. Existing guaranteed salary and termination costs remain payable.']]){
 d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!==id);
 if(!d.resolvedQuestions.some(q=>q.id===id))d.resolvedQuestions.push({id,answer,adoptedOn:'2026-10-29',source:'Actual human answer to '+source,policy});
}
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
for(const [file,policy] of [['개막후보-빈자리','V-depth'],['룰5-반환수락','R-return-value']]){
 const p=`../../outputs/미국형-설정제안-20261028/${file}.html`;let html=await fs.readFile(p,'utf8');
 const messages={ko:`2026년 10월 29일 ${policy}를 채택했습니다. 다른 안은 미채택 비교안입니다.`,en:`${policy} was adopted on October 29, 2026. Other alternatives remain unadopted.`,ja:`2026年10月29日に${policy}を採用しました。他案は未採用の比較案です。`};
 if(!html.includes(`data-adopted="${policy}"`))html=html.replace(/(<article lang="(ko|en|ja)"[^>]*>)/g,(all,start,l)=>`${start}<p data-adopted="${policy}">${messages[l]}</p>`);
 await fs.writeFile(p,html);
}
console.log('Recorded V-depth and R-return-value; no saves changed.');
