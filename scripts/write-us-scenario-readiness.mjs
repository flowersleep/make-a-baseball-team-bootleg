/** Source-backed implementation gap report, not an adopted scenario redesign. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve('../../outputs/미국형-설정제안-20261028'),name='시나리오-연결점검.html';
const style=(await fs.readFile(path.join(root,'세금납부와-과납공제.html'),'utf8')).match(/<style>[\s\S]*?<\/style>/)?.[0];if(!style)throw new Error('Existing proposal style missing');
const refs=['src/leagues/us/state.ts','src/leagues/us/ui/Setup.tsx','src/leagues/us/save-check.ts','src/leagues/us/engine-adapter.ts','src/league/scenarios.ts','src/league/fantasy.ts','src/league/rogue.ts','src/league/ward.ts','src/leagues/us/scenario-finance.ts','src/leagues/us/scenario-goals.ts','src/leagues/us/live-year-settlement.ts'];
const sources=await Promise.all(refs.map(async file=>({file,sha256:createHash('sha256').update(await fs.readFile(file)).digest('hex')})));
const report={checkedAt:new Date().toISOString(),kind:'source-readiness-audit',fullGameComplete:false,scope:'American scenario selection and runtime use; this does not certify any complete playable scenario',sources,
 finding:'Recession and unpopular sport now apply source finance/attendance factors and title goals to new versioned games. Production founding, regression and native persistence checks passed. Past now uses the source2016 preset, preserves custom years and uses frozen2026 rules without a title deadline. Ward, rescue and fantasy remain unimplemented and disabled for new starts. No complete subsequent live season is certified.',
 original:{past:{era:-10,free:true},recession:{fund:0.7,payroll:0.75,support:0.75,titleWithin:5},unpopular:{support:0.85,crowd:0.72,titleWithin:5},ward:{injury:2,rehab:1.4,fatigue:1,pitchLimit:6,titleWithin:5},rescue:{seasons:5,trades:2,extensions:2,extensionYears:3,extensionRaise:1.8,projectsInSourceMoney:150000,titleWithinAfterTakeover:3},fantasy:{year:2027,seasons:[2028,2029,2030],classRounds:11,rankPoints:10,post:{wildcard:5,semipo:10,po:15,runnerUp:25,champion:40},gradeThresholds:{S:330,A:260,B:190,C:120},contracts:'assigned unchanged',order:'saved snake lottery',sourceExceptions:'foreign-contract players and inactive military players retain their clubs'}},
 nextWork:['Inspect and connect original injury/rehabilitation state before enabling the ward modifiers.','Prepare explicit choices for fantasy eligibility,175-player capacity,amateur integration,consent and32-team scoring.','Prepare explicit choices for rescue USD costs and legal autonomous transactions; preserve the original five-year control and source decision preferences.'],
 boundary:'These are verified gaps and source constants, not user-adopted new policies. No scenario is removed, no default is substituted, no runtime source or saved game is changed by this report.'};
await fs.writeFile('docs/us-scenario-readiness-20261030.json',JSON.stringify(report,null,2)+'\n');
const data={
 ko:{title:'미국형 시나리오 연결 점검',notice:'현재 구현 상태를 설명하는 점검표입니다. 새 규칙을 확정하거나 게임 설정을 변경하지 않습니다.',intro:'시나리오 이름과 저장값은 존재하지만, 미국형 진행 코드에는 선택값을 실제 규칙에 적용하는 연결이 아직 없습니다. 샌드박스의 시즌 검증과 별도로 해결해야 할 항목입니다.',heads:['항목','확인한 원본 규칙','미국형에 필요한 연결'],rows:[
 ['샌드박스','승인한 창단·리그·재정 규칙','초기 경력 재검증 실행 중. 확장 지명과 이후 전체 시즌은 미완료.'],
 ['백 투 더 패스트','10년 이른 자유 창단. 우승 제한 없음.','시작 연도 표시·선택 연결. 사용자의 연도 선택권과 고정 2026 규칙 유지.'],
 ['불경기','창단 자금 ×0.7, 연봉 예산 ×0.75, 지원 ×0.75. 참가 후 5시즌 안에 우승.','재정 프로필에 원본 배율 적용, 시즌별 목표·메달·저장 기록 연결.'],
 ['불인기 종목','사용자 지원 ×0.85, 모든 구단 관중 ×0.72. 참가 후 5시즌 안에 우승.','F1 수입과 원본 관중식에 시나리오 조건 연결.'],
 ['부상병동','부상 확률 ×2, 회복 기간 ×1.4, 주요 능력 −1, 선발 한계 투구수 −6.','현재 미국형 경기 어댑터는 빈 부상 목록을 사용. 기본 부상·회복 기록부터 연결 필요.'],
 ['살려야 한다','창단부터 5년 자동 운영 후 인계, 이후 3시즌 안에 우승. 겨울마다 유망주 교환·고액 연장 등.','달러 지출 기준, 선수 동의·보장계약을 지키는 자동 거래와 전체 자동 운영 연결 필요.'],
 ['판타지 드래프트','계약 승계, 저장되는 뱀형 추첨, 기존 계약자와 11라운드분 신인 혼합. 다음 3시즌 성적으로 평가.','32구단·175명 정원·20라운드 신인제도·거부권과 충돌하는 부분 및 순위 점수 기준을 별도로 확정해야 함.']
 ],tail:'원본에 있는 배율과 목표는 보존 대상입니다. 미국형에 없는 값이나 특례는 임의로 정하지 않습니다. 이 문서는 구현 완료 증거가 아닙니다.'},
 en:{title:'American scenario integration review',notice:'This report describes current implementation gaps. It does not approve new rules or change game settings.',intro:'Scenario names and saved selections exist, but the American runtime does not yet apply those selections to gameplay. These gaps remain separate from the sandbox season audit.',heads:['Scenario','Verified source behavior','Required American integration'],rows:[
 ['Sandbox','Approved founding, league and financial rules.','A fresh history audit is running. Expansion and the following complete season remain unproven.'],
 ['Back to the Past','Free founding ten years earlier; no championship deadline.','Connect the displayed start year while retaining editable years and frozen2026 rules.'],
 ['Recession','Starting cash ×0.7, payroll budget ×0.75, support ×0.75; title within five participating seasons.','Apply source factors to financial profiles; connect goals, medals and saved progress.'],
 ['Unpopular Sport','User support ×0.85; every club attendance ×0.72; title within five seasons.','Connect the scenario to F1 receipts and the source attendance formula.'],
 ['Injury Ward','Injury chance ×2; recovery ×1.4; primary tools −1; starter pitch limit −6.','The American adapter currently supplies an empty injury map. Persistent base injury and recovery state must be connected first.'],
 ['Rescue','Five founding-year-based seasons under autonomous control, then three seasons to win; damaging trades and extensions each winter.','Specify dollar costs and lawful autonomous transactions respecting consent and guarantees; connect full automatic control.'],
 ['Fantasy Draft','Inherited contracts; saved snake lottery; existing players plus11 rounds of rookies; next three seasons scored.','Resolve conflicts with32 clubs,175-player capacity,20-round recruitment and consent rights, then define the ranking-score mapping.']
 ],tail:'Existing source factors and goals must be preserved. Missing American values or exceptions require user decisions. This report is not proof of completion.'},
 ja:{title:'米国型シナリオの実装点検',notice:'現在の未実装箇所を示す点検表です。新しい規則の採用やゲーム設定の変更は行いません。',intro:'シナリオ名と選択値の保存はありますが、米国型の進行処理には選択値を実際の規則に反映する接続がまだありません。サンドボックスのシーズン検証とは別に対応が必要です。',heads:['項目','確認した原作の規則','米国型で必要な接続'],rows:[
 ['サンドボックス','採用済みの創設・リーグ・財政規則。','初期経歴を再検証中。拡張ドラフトと翌年の全シーズンは未完了。'],
 ['過去へ','10年前からの自由な創設。優勝期限なし。','開始年の表示と選択を接続。年の編集と固定した2026年規則を維持。'],
 ['不況','創設資金×0.7、年俸予算×0.75、支援×0.75。参入後5シーズン以内に優勝。','財政設定に原作の倍率を適用し、目標・メダル・保存記録を接続。'],
 ['不人気競技','ユーザー球団への支援×0.85、全球団の観客数×0.72。5シーズン以内に優勝。','F1収入と原作の観客数計算に条件を接続。'],
 ['負傷病棟','負傷確率×2、回復期間×1.4、主要能力−1、先発の球数上限−6。','現在の米国型アダプターは空の負傷一覧を使用。基本の負傷・回復記録から接続が必要。'],
 ['再建','創設から5年間の自動運営後に引き継ぎ、続く3シーズン以内に優勝。毎冬、不利な交換や高額延長などを実行。','ドル支出の基準と、同意権・保証契約を守る自動取引を定め、全自動進行を接続。'],
 ['ファンタジードラフト','契約を引き継ぎ、保存される蛇行順の抽選で既存選手と新人11巡分を混合指名。翌3シーズンを採点。','32球団・175人定員・新人20巡制・拒否権との衝突と順位得点の換算を別途決定する必要。']
 ],tail:'原作の倍率と目標は維持対象です。米国型にない数値や特例を独断で決めません。この文書は実装完了の証明ではありません。'}
};
// Refresh only implementation status; the unanswered fantasy choices below stay proposals.
data.ko.intro='불경기·불인기 종목은 원본 재정·관중·우승 목표를 새 게임에 연결했습니다. 백 투 더 패스트도 원본 2016년 기본값과 직접 연도 선택을 연결했습니다. 나머지 세 시나리오는 구현·규칙 확인이 남아 새 게임 선택을 비활성화했습니다. 전체 후속 시즌 완료를 뜻하지 않습니다.';
data.en.intro='Recession and Unpopular Sport now apply source finances, attendance and championship goals to new games. Back to the Past also uses its source2016 preset with editable years. Three other scenarios remain disabled for new starts pending implementation and rule decisions. This does not certify a complete subsequent season.';
data.ja.intro='不況・不人気競技は原作の財政・観客数・優勝目標を新規ゲームに接続しました。過去シナリオも原作の2016年設定と年の編集を接続しました。他の3シナリオは実装と規則確認が残るため、新規開始を無効にしています。翌年の全シーズン完了を意味しません。';
data.ko.rows[0][2]='초기 20년 추정·11년 실제 경기, 총 128,903경기 검증 완료. 확장 지명과 이후 전체 시즌은 미완료.';
data.en.rows[0][2]='Fresh history passed:20 estimated and11 observed years,128,903 games. Expansion and the following complete season remain unproven.';
data.ja.rows[0][2]='初期20年の推定・11年の実試合計算、計128,903試合を検証済み。拡張ドラフトと翌年の全シーズンは未完了。';
data.ko.rows[1][2]='2016년 기본값·직접 연도 수정·참가 달력 연도 변경 연결. 2026 규칙·재정 유지, 우승 기한 없음. 3개 언어와 실제 EXE 저장·재실행 검증 완료.';
data.en.rows[1][2]='Source2016 preset, editable years and shifted entry calendars connected. Fixed2026 rules/economy, no title deadline. Three-language UI and actual EXE save/restart verified.';
data.ja.rows[1][2]='原作の2016年設定・年の編集・参入カレンダーの年変更を接続。2026年規則と財政を維持し、優勝期限なし。3言語と実際のEXE保存・再起動を検証済み。';
data.ko.rows[2][2]='창단 자금·FA 예산·연간 지원 연결 및 실제 창단 검증 완료. 저장된 시즌 결과로 5시즌 목표와 2·4·5시즌 메달 판정. 기존 저장은 소급 변경하지 않음.';
data.en.rows[2][2]='Starting cash, FA budgets and annual support connected and verified at actual founding. Saved championships determine the five-season goal and2/4/5-season medals. Legacy saves remain unchanged.';
data.ja.rows[2][2]='創設資金・FA予算・年間支援を接続し、実際の創設処理を検証済み。保存された優勝結果で5シーズンの目標と2・4・5シーズンのメダルを判定。旧セーブは変更しません。';
data.ko.rows[3][2]='정규·포스트시즌 전체 구단의 관중 수요에 원본 배율을 좌석 상한 전에 적용. 사용자 지원과 5시즌 우승 목표 연결. 3개 언어·저장·재실행 검증 완료.';
data.en.rows[3][2]='Source demand factor applies before capacity for all clubs in regular and postseason play. User support and the five-season goal are connected. Three-language UI and native persistence verified.';
data.ja.rows[3][2]='通常・ポストシーズンの全球団の観客需要に、収容上限より前に原作の倍率を適用。ユーザー支援と5シーズンの優勝目標を接続。3言語と保存・再起動を検証済み。';
const choices={
 ko:{title:'판타지 드래프트: 먼저 정할 두 항목',note:'아래는 미채택 비교안입니다. 두 선택만으로 날짜·점수·예산 특례까지 확정되지는 않습니다. 기존 선수의 능력과 계약상 보장급여는 모두 유지합니다.',rows:[['FT-separate · 신인 별도 (추천)','기존 계약 선수만 재배분합니다. 승인한 20라운드 신인 드래프트와 국제계약은 원래 연간 일정대로 유지합니다.','원본의 신인 혼합·해당 겨울 신인 드래프트 생략 방식을 미국형에 맞춰 바꾸는 안입니다.'],['FT-mixed · 원본처럼 혼합','기존 선수와 신인을 같은 판타지 지명에 넣습니다.','원본은 11라운드분 신인이지만 미국형은 20라운드입니다. 신인 수·계약 시점·계약금·175명 정원 특례를 추가로 결정해야 합니다.'],['FP-retain · 거부권 보유자 잔류 (추천)','10년/5년 보호 또는 계약상 트레이드 거부권을 가진 선수는 원소속에 남고 나머지만 재배분합니다.','권리를 임의로 포기한 것으로 기록하지 않습니다. 잔류 선수도 40인·175명 정원과 예산에 포함됩니다.'],['FP-exception · 판타지 한정 재배분','이 시나리오의 판타지 지명에만 보호·거부권 적용을 유예해 함께 재배분합니다.','현실 규칙이 아닌 게임용 특례입니다. 이후 일반 거래에는 원래 권리를 다시 적용합니다.']],heads:['비교안','동작','영향과 남은 확인']},
 en:{title:'Fantasy draft: two initial decisions',note:'These alternatives are not adopted. Choosing them does not settle dates, scoring or budget exceptions. Player abilities and guaranteed contractual salary are preserved in all cases.',rows:[['FT-separate · Separate rookies (recommended)','Redistribute contracted players only. Keep the approved20-round amateur draft and international market on their normal annual schedules.','This adapts the source mixed-rookie pool and skipped winter rookie draft to the American format.'],['FT-mixed · Mixed source format','Put existing players and rookies in the same fantasy draft.','The source uses11 rookie rounds; the American format uses20. Candidate counts, signing dates, bonuses and175-player capacity exceptions still need decisions.'],['FP-retain · Protected players stay (recommended)','Players with10-and-5 protection or contractual no-trade clauses remain with their clubs; redistribute the others.','No consent is invented. Retained players still count toward40-man and175-player limits and budgets.'],['FP-exception · Fantasy-only redistribution','Suspend those protections only for this scenario fantasy draft and include the players.','A game exception, not an official rule. Original rights apply again to later ordinary transactions.']],heads:['Alternative','Behavior','Impact and remaining decisions']},
 ja:{title:'ファンタジードラフト：最初に決める2項目',note:'以下は未採用の比較案です。この2項目だけで日程・採点・予算の特例が決まるわけではありません。どの案でも選手能力と契約上の保証給与は維持します。',rows:[['FT-separate · 新人は別枠（推奨）','契約中の選手だけを再配分します。採用済みの新人20巡ドラフトと国際契約市場は通常の年間日程を維持します。','原作の新人混合指名と、その冬の新人ドラフト省略を米国型に合わせて変更する案です。'],['FT-mixed · 原作どおり混合','既存選手と新人を同じファンタジードラフトで指名します。','原作は新人11巡分、米国型は20巡です。人数・契約時期・契約金・175人定員の特例を追加で決める必要があります。'],['FP-retain · 保護対象は残留（推奨）','10年／5年の保護または契約上のトレード拒否権がある選手は元の球団に残し、それ以外を再配分します。','同意を捏造しません。残留選手も40人枠・175人定員・予算に含みます。'],['FP-exception · この指名だけ再配分','このシナリオのファンタジードラフトに限り保護・拒否権を猶予し、対象選手も再配分します。','公式規則ではなくゲーム用の特例です。その後の通常取引では元の権利を再び適用します。']],heads:['比較案','動作','影響と残る確認']}
};
choices.ko.rows[3][2]='현실 규칙이 아닌 게임용 특례입니다. 이후 일반 거래는 기존 규정을 적용하며 10년/5년 자격은 실제 소속 이력으로 계산합니다.';
choices.en.rows[3][2]='A game exception, not an official rule. Later ordinary transactions use normal rules;10-and-5 eligibility follows actual club tenure.';
choices.ja.rows[3][2]='公式規則ではなくゲーム用の特例です。その後の通常取引には通常規則を適用し、10年／5年の資格は実際の所属履歴で計算します。';
const table=(heads,rows)=>`<table><thead><tr>${heads.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const articles=Object.entries(data).map(([lang,t])=>{const c=choices[lang];return `<article lang="${lang}" ${lang==='ko'?'':'hidden'}><h1>${t.title}</h1><p class="notice">${t.notice}</p><p>${t.intro}</p>${table(t.heads,t.rows)}<p>${t.tail}</p><h2>${c.title}</h2><p>${c.note}</p>${table(c.heads,c.rows)}</article>`;}).join('');
await fs.writeFile(path.join(root,name),`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Scenario integration review</title>${style}<style>@media(min-width:800px){th:first-child,td:first-child{width:16%;word-break:keep-all}th:nth-child(2),td:nth-child(2){width:40%}}</style><main><nav><button data-lang="ko">한국어</button> <button data-lang="en">English</button> <button data-lang="ja">日本語</button></nav>${articles}</main><script>document.querySelectorAll('[data-lang]').forEach(b=>b.onclick=()=>{document.documentElement.lang=b.dataset.lang;document.querySelectorAll('article').forEach(a=>a.hidden=a.lang!==b.dataset.lang)})</script></html>`);
console.log(JSON.stringify({report:'docs/us-scenario-readiness-20261030.json',html:path.join(root,name),runtimeChanged:false,policiesAdopted:false}));
