import fs from 'node:fs/promises';
const rows=[
['us.winterEvents.job.rule5Return','룰 5 반환 응답 대기','Awaiting Rule 5 return response','ルール5返還の回答待ち'],
['us.rule5Return.title','룰 5 선수 반환','Rule 5 player returns','ルール5選手の返還'],
['us.rule5Return.help','기록된 시험 기간 15일과 정식 웨이버를 거친 뒤 원소속 구단에 반환을 제안합니다. 반환이 끝날 때까지 선수의 현재 등록 상태를 유지합니다.','After 15 recorded trial days and formal waivers, offer the player back to the original club. The current assignment remains in effect until the procedure finishes.','記録された15日間の試用期間と正式なウェーバーを経て、元の球団に返還を提案します。手続きが終わるまで現在の登録を維持します。'],
['us.rule5Return.choose','반환할 선수 선택','Choose a player to return','返還する選手を選択'],
['us.rule5Return.level','배치할 마이너 단계','Minor assignment level','配属するマイナー階級'],
['us.rule5Return.fallbackLevel','원소속 구단이 거절할 경우 배치','Assignment if the original club declines','元球団が断った場合の配属先'],
['us.rule5Return.start','웨이버·반환 절차 시작','Start waivers and return procedure','ウェーバー・返還手続き開始'],
['us.rule5Return.trial','실제로 기록된 시험 기간 15일을 먼저 채워야 합니다.','Fifteen trial days must first be recorded.','実際に記録された試用期間が15日に達する必要があります。'],
['us.rule5Return.unavailable','현재 등록·부상·진행 중인 절차 때문에 반환을 시작할 수 없습니다.','The current roster, injury or pending procedure prevents starting a return.','現在の登録、負傷、進行中の手続きにより返還を開始できません。'],
['us.rule5Return.offer','{club}에서 반환을 제안했습니다. 반환 대금 {fee}, 응답 마감 {deadline}.','{club} has offered a return. Return fee: {fee}. Response deadline: {deadline}.','{club}から返還の提案が届きました。返還料：{fee}、回答期限：{deadline}。'],
['us.rule5Return.room','수락하려면 175명 정원 안에 빈자리가 있어야 합니다. 필요한 선수 정리는 직접 결정하세요. 마감까지 수락하지 않으면 거절로 기록됩니다.','Acceptance requires room within the 175-player limit. Make any necessary roster releases yourself. No acceptance by the deadline is recorded as a rejection.','受け入れには175人枠の空きが必要です。必要な選手整理は自分で決めてください。期限までに受け入れなければ拒否として記録されます。'],
['us.rule5Return.accept','대금 지급·반환 수락','Pay fee and accept return','返還料を支払い受け入れる'],
['us.rule5Return.reject','반환 거절','Decline return','返還を断る'],
['us.rule5Return.forecast','현재 배치를 유지할 때 남은 계약의 예상 기본급 부담: 우리 구단 {original}, 반환 구단 {returning}. 실제 지급액은 일별 배치 기록으로 정산합니다.','Projected remaining base salary at this assignment: our club {original}, returning club {returning}. Actual payments follow daily assignment records.','この配属を維持した場合の残り契約の基本給負担見込み：当球団 {original}、返還元球団 {returning}。実際の支払いは日々の配属記録から精算します。'],
['us.rule5Return.blocked','정원·예산·계약 또는 이전 급여 증빙을 확인해야 수락할 수 있습니다.','Acceptance requires valid capacity, budget, contract and prior salary evidence.','定員、予算、契約、過去の給与記録を確認できる必要があります。'],
['us.rule5Return.receipts','완료된 반환 기록','Completed return records','完了した返還の記録'],
['us.rule5Return.salaryHelp','선수의 총급여를 유지하며 반환일부터 두 구단의 부담을 나눕니다. 반환 대금과 계약금은 기본급과 별도로 기록합니다.','The player’s total salary is preserved, with costs shared from the return date. Return fees and signing bonuses are recorded separately.','選手の給与総額を維持し、返還日から両球団の負担を分けます。返還料と契約金は基本給と別に記録します。']];
const f='src/i18n/port-messages.tsv';let text=await fs.readFile(f,'utf8');for(const r of rows)if(!text.split(/\r?\n/).some(l=>l.startsWith(r[0]+'\t')))text=text.trimEnd()+'\n'+r.join('\t')+'\n';await fs.writeFile(f,text);
