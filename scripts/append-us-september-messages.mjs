import fs from 'node:fs/promises';
const rows=[
['us.september.title','9월 추가 등록','September reserve selection','9月の追加登録'],
['us.september.help','기존 40인 명단만으로 현역 28명을 구성할 수 없습니다. 빈 40인 자리에 등록할 선수를 직접 선택하세요. 계약과 급여를 확인한 뒤 기존 명단에서 가능한 승격을 함께 처리합니다.','The current reserve list cannot form a 28-player active roster. Choose a player for a vacant 40-man place. Contract and salary checks precede selection and the remaining legal recalls.','現在の40人枠だけでは現役28人を編成できません。空き枠に追加する選手を選択してください。契約と給与を確認して登録し、既存名簿から可能な昇格を併せて行います。'],
['us.september.choose','추가 등록 선수','Player to add','追加登録する選手'],
['us.september.submit','계약 전환·등록·승격','Select contract and promote','契約移行・登録・昇格'],
['us.september.legal','정원·급여·승격 조건을 충족합니다.','Roster, salary and recall requirements are met.','定員・給与・昇格の条件を満たしています。'],
['us.september.blocked','이 선수로는 정원·급여·승격 조건을 충족할 수 없습니다.','This choice does not satisfy the roster, salary or recall requirements.','この選手では定員・給与・昇格の条件を満たせません。']];
const f='src/i18n/port-messages.tsv';let text=await fs.readFile(f,'utf8');for(const r of rows)if(!text.split(/\r?\n/).some(l=>l.startsWith(r[0]+'\t')))text=text.trimEnd()+'\n'+r.join('\t')+'\n';await fs.writeFile(f,text);
