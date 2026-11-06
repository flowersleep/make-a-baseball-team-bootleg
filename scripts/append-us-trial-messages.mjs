import fs from 'node:fs/promises';
const rows=[
['us.rule5Trial.title','룰 5 시험 기간','Rule 5 trial period','ルール5試用期間'],
['us.rule5Trial.help','개막 준비 훈련과 정규시즌의 실제 참가일을 기록합니다. 15일을 채워도 웨이버와 반환 절차를 마쳐야 마이너에 배치할 수 있습니다.','Records observed preparation training and regular-season attendance. Completing 15 days does not replace the waivers and return procedure required for a minor assignment.','開幕準備練習とレギュラーシーズンの実際の参加日を記録します。15日を満たしても、マイナー配属にはウェーバーと返還手続きが必要です。'],
['us.rule5Trial.start','기록 시작일','Observation start','記録開始日'],
['us.rule5Trial.progress','시험 기간 진행','Trial progress','試用期間の進捗'],
['us.rule5Trial.record','참가 기록','Attendance record','参加記録'],
['us.rule5Trial.days','{count} / 15일','{count} / 15 days','{count} / 15日'],
['us.rule5Trial.complete','{date}에 15일 충족','15 days reached on {date}','{date}に15日を達成'],
['us.rule5Trial.spring','개막 준비 훈련','Opening preparation','開幕準備練習'],
['us.rule5Trial.regular','정규시즌 현역 등록','Regular-season active roster','レギュラーシーズン現役登録'],
['us.rule5Trial.empty','아직 기록된 참가일이 없습니다.','No attendance days recorded yet.','参加日の記録はまだありません。']];
const f='src/i18n/port-messages.tsv';let text=await fs.readFile(f,'utf8');for(const r of rows)if(!text.split(/\r?\n/).some(l=>l.startsWith(r[0]+'\t')))text=text.trimEnd()+'\n'+r.join('\t')+'\n';await fs.writeFile(f,text);
