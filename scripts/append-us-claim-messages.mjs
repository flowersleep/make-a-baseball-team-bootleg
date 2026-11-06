import fs from 'node:fs/promises';
const file='src/i18n/port-messages.tsv',rows=[
 ['us.winterEvents.openingReview','컴퓨터 구단 명단 재검토','CPU roster review','CPU球団の名簿再確認'],
 ['us.claim.review','청구 전 명단 확인','Review receiving roster','請求前の名簿確認'],
 ['us.claim.help','영입 후 현역 명단을 선택하세요. 청구와 필요한 선수 배치가 함께 가능해야 하며, 성사되면 5만 달러를 지급합니다.','Choose the active roster after acquisition. The claim and required assignments must succeed together; a successful claim costs $50,000.','獲得後の現役名簿を選んでください。請求と必要な配属を一括で実行できることが必要です。成立時に5万ドルを支払います。'],
 ['us.claim.cannotPlan','현재 보유 선수와 정원으로는 배치안을 만들 수 없습니다.','A receiving roster cannot be proposed with the current players and roster limits.','現在の所属選手と定員では配属案を作成できません。'],
 ['us.claim.blocked','선택한 명단에는 아직 끝나지 않은 동의·웨이버 또는 등록 절차가 필요합니다. 명단을 변경한 뒤 다시 확인하세요.','This roster requires consent, waivers or registration procedures that are not complete. Change the selection and review it again.','この名簿には未完了の同意・ウェーバー・登録手続きが必要です。選択を変更して再確認してください。'],
 ['us.claim.confirm','이 명단으로 청구 제출','Submit claim with this roster','この名簿で請求を提出'],
 ['us.claim.close','명단 확인 닫기','Close roster review','名簿確認を閉じる']];
let text=await fs.readFile(file,'utf8');for(const r of rows)if(!text.split(/\r?\n/).some(l=>l.startsWith(r[0]+'\t')))text=text.trimEnd()+'\n'+r.join('\t')+'\n';await fs.writeFile(file,text);
