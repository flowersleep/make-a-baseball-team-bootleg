import fs from 'node:fs/promises';
const file='docs/us-design-decisions.json',d=JSON.parse(await fs.readFile(file,'utf8'));
d.pendingQuestions=d.pendingQuestions.filter(q=>q.id!=='openingRosterCalendar');
if(!d.resolvedQuestions.some(q=>q.id==='openingRosterCalendar'))d.resolvedQuestions.push({id:'openingRosterCalendar',answer:'R-camp',adoptedOn:'2026-10-29',source:'Actual user answer to call_d1fdfda76e4e4dffab6feb64237a1a62 item0',policy:'Actual opening-roster consent, waivers and assignments begin33 days before the actual scheduled Major opener. No retroactive option, salary or registration records. The default also applies to existing preview saves whose lead-time field is absent.'});
await fs.writeFile(file,JSON.stringify(d,null,2)+'\n');
const proposal='../../outputs/미국형-설정제안-20261028/개막명단-처리시점.html',html=await fs.readFile(proposal,'utf8'),messages={ko:'2026년 10월 29일 R-camp(개막 33일 전)를 채택했습니다. R-late는 미채택 비교안입니다.',en:'R-camp (33 days before Opening Day) was adopted on October29,2026. R-late remains unadopted.',ja:'2026年10月29日にR-camp（開幕33日前）を採用しました。R-lateは未採用の比較案です。'};
await fs.writeFile(proposal,html.replace(/(<article lang="(ko|en|ja)"[^>]*>)/g,(all,start,locale)=>`${start}<p data-adopted="R-camp">${messages[locale]}</p>`));
console.log('Recorded R-camp; no save was changed.');
