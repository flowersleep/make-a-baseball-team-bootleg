import fs from 'node:fs';
import path from 'node:path';
const out=path.resolve('..','..','outputs','미국형-설정제안-20261028','신인시장-확장규칙.html');
const text={
ko:{title:'신인 시장과 32구단 확장 규칙',status:'DL1 확정 · 나머지는 비교안이며 선택 전 적용하지 않습니다.',intro:'20라운드 신인 드래프트와 국제계약 시장을 구현합니다. 선수 능력과 협상 반응은 원본을 사용합니다. 실제 2026년 규칙과, 32구단 게임을 위한 추가 설정을 구분했습니다.',sections:[
['1. 20개 비진출 구단 추첨',[
['DL1 · 확정','공식 18개 가중치에 19·20위의 가중치 1씩을 추가하고 합계 1,002로 나눕니다. 최하위 3팀은 각각 16.4671%, 마지막 2팀은 각각 0.0998%입니다. 추첨 6자리, 연속 당첨 제한, 추첨 불가 구단의 가장 빠른 10번 지명은 유지합니다. 참가 불가 팀을 뺀 뒤 확률을 다시 계산합니다.'],
['DL2 · 비교용','20개 팀에 같은 가중치를 부여합니다. 제외 팀이 없을 때 각 5%입니다. 성적이 나쁜 팀의 유리함이 크게 줄어드는 안입니다.']]],
['2. 신생팀의 첫 지명 순번',[
['DE1 · 성적이 생길 때까지 마지막','이전 메이저 정규시즌 성적이 없는 두 신생팀은 각 라운드의 기본 31·32번을 받습니다. 첫 상대 순서는 저장되는 추첨으로 정하고 다음 해 교대합니다. 같은 해에는 모든 라운드가 같은 순서입니다. E1 준비 시즌과 첫 메이저 시즌의 드래프트 모두 적용하며, 첫 메이저 시즌을 마친 뒤부터 실제 성적을 사용합니다.'],
['DE2 · 공동 최하위 취급','메이저 성적이 없을 때 두 신생팀과 기존 최하위 1팀에 상위 3개 추첨 가중치를 부여합니다. 2~20라운드는 신생팀 2개가 먼저 지명합니다. 신생팀 지원이 강한 게임용 규칙이며, 실제 확장 규칙은 아닙니다.'],
['역사 자료','1996년 두 신생팀은 기존 28팀 뒤에서 전체 29·30번을 지명했습니다. 1998년에도 확인 가능한 후반 라운드는 29·30번 순서였습니다. 당시 보상 지명·FA 계약으로 전체 지명 번호가 달라졌으므로, 이를 2026년 추첨 규칙과 동일하다고 보지는 않습니다.']]],
['3. 계약금 슬롯 확대',[
['DS1 · 전체 지명 번호 유지','2026년 공식 전체 1~313번 금액을 사용합니다. 10라운드 이내의 추가 지명 번호가 313을 넘으면 공식 표의 최저 금액 191,900달러를 사용합니다. 실제 구단의 지명권 박탈은 복사하지 않습니다.'],
['DS2 · 금액 곡선 비례 확대','보상·추가 지명이 확정된 1~10라운드 전체 지명 수에 공식 313개 금액 곡선을 비례 확장하고 100달러 단위로 반올림합니다. 첫 11,350,600달러와 마지막 191,900달러는 유지합니다. 중간 지명권의 금액과 총 지출은 DS1보다 커집니다.'],
['공식 공통 규칙','기본은 20라운드 × 32팀 = 640지명입니다. 보상·경쟁균형·PPI 지명은 더하고, 박탈·지명 포기는 반영하므로 최종 인원이 항상 640명인 것은 아닙니다. 1~10라운드 미계약 슬롯은 풀에서 제거합니다. 11라운드 이후 및 미지명 선수는 계약금 150,000달러 초과분만 풀에 포함합니다.']]],
['4. 수익공유와 경쟁균형 분류',[
['DC1 · 신생팀도 지원 대상','기존 30팀은 2026년 공식 경쟁균형 대상 15팀에 대응하는 가상 구단을 고정 분류로 사용합니다. 두 신생팀도 수익공유 수령 구분에 넣고 첫 추가지명은 CB-B로 시작합니다. 이후 A/B를 매년 교대합니다.'],
['DC2 · 신생팀은 일반 구분','기존 구단 분류는 DC1과 같습니다. 두 신생팀은 비수령 구분이며 CB 추가지명을 받지 않습니다. 추첨 연속 당첨 제한과 QO 계약의 지명권 박탈도 해당 구분을 따릅니다.'],
['경계','이 분류로 존재하지 않는 수익공유 현금 수입을 만들지 않습니다. CBT 납부 여부는 게임에서 실제 계산한 이전 시즌 급여를 사용합니다. 기존 구단의 실제 CBT 벌금은 복사하지 않습니다.']]],
['5. 국제계약 보너스 풀',[
['DI1 · 공개 비징계 3단계','일반 6,679,200달러 / 이전 CB-A 7,357,100달러 / 이전 CB-B 8,034,900달러를 게임의 고정 시작 금액으로 삼습니다. 이후 게임에서 발생한 QO 감액·재분배만 적용합니다. 이 공개 금액에 현실의 재분배가 이미 포함되어 있어, 공식 원금의 완전 재현이 아닌 게임용 기준입니다. 이전 CB 기록이 없는 신생팀은 첫해 일반 금액입니다.'],
['DI2 · 전 구단 같은 기본액','모든 팀에 6,440,000달러를 부여한 뒤 게임의 QO 감액·재분배를 적용합니다. 이 금액은 공식 공개 징계 금액에서 역산한 값입니다. CB 구분에 따른 증액이 없어 단순하지만 현실 차이를 생략하는 안입니다.'],
['공식 공통 규칙','1월 15일~12월 15일 계약, 이전 11월 1일까지 사전 등록이 필요합니다. 10,000달러 이하 계약금은 풀에서 제외하지만, 10,001달러면 전체 금액을 차감합니다. 풀 초과 계약은 불가합니다. 풀 양수는 원래 금액의 누적 60% 한도, 거래 단위는 250,000달러입니다. 전체 잔액 양도는 단위 예외입니다.']]],
['6. 후보 공급과 가상 자격 기록',[
['DG1 · 지명 수의 1.5배','국내 자격 후보는 최종 지명 수의 1.5배 이상, 국제 후보는 팀당 20명 이상을 원본 생성기로 만듭니다. 보상 전 32팀 기준 최소 국내 960명·국제 640명입니다. N1·R95·Q1을 유지하며 능력치를 바꾸지 않습니다. 다른 거주 자격의 여분 후보를 삭제해 비율을 맞추지 않습니다.'],
['DG2 · 더 넓은 후보 시장','국내 후보는 지명 수의 2배, 국제 후보는 팀당 30명 이상입니다. 후보 선택지와 저장 용량이 늘어납니다. 능력 분포를 높이는 방식은 아닙니다.'],
['함께 검토할 기록','국제 후보에게 이전 11월 1일의 가상 사전 등록을 기록합니다. 원본 생성기의 성인 연령을 유지합니다. 별도의 16세 선수 생성은 포함하지 않습니다. 대학 잔여 자격은 원본 졸업 0년·조기 진출 1년·단기대 2년·고교 4년, 공통 가을 학기 시작일은 9월 1일로 제안합니다. 모두 게임용 가상 기록이며 실존 학교명은 사용하지 않습니다. 건강검사 정상 기록만 명시하고 무작위 질병·약물 사건은 만들지 않습니다.']]],
['7. 신인 계약금 요구와 협상',[
['DB1 · 슬롯 기준 요구','국내 1~10라운드는 지명 슬롯 금액, 11~20라운드와 미지명 선수는 150,000달러를 요구합니다. 국제 후보는 공개평가 순위에 대응하는 국내 슬롯 금액을 참고하되 최소 10,000달러·최대 3,000,000달러로 제한합니다. 원본의 성격·난이도에 따른 협상 반응을 같은 금액 단위로 연결합니다.'],
['DB2 · 국제 후보 등급별 요구','국내는 DB1과 같습니다. 국제 후보는 공개평가 상위 1% 2,500,000달러, 다음 4% 1,000,000달러, 다음 15% 250,000달러, 나머지 10,000달러를 요구합니다. 원본 협상 반응은 유지합니다. 이 요구액은 공식 급여가 아닌 제안입니다.'],
['지명과 계약은 별도','선택했다는 이유로 계약을 자동 확정하거나 급여·경력을 먼저 기록하지 않습니다. 계약 시 실제 날짜와 금액을 저장합니다. 원작의 한국형 슬롯 공식을 32팀에 그대로 쓰면 일부 값이 음수가 되어 미국형에는 적용하지 않습니다.']]],
['8. 입단 정원과 PPI',[
['정원 처리 제안','확정한 배치 선수 175명은 유지합니다. 미계약 지명권은 정원 밖 협상 권리입니다. 계약으로 175명을 넘게 되면 방출 등 명시적인 정리 결정을 먼저 요구합니다. AI의 공개평가 기반 정리 정책도 별도로 확정해야 하며, 선수를 몰래 방출하지 않습니다.'],
['DP1 · 가상 공개 유망주 순위','실제 3개 매체 중 2개 이상 상위 100위라는 조건을, 원본의 공개 미래평가로 만든 게임 내 상위 100위 공시로 대체합니다. 동률은 공개 현재평가와 저장 추첨으로 해결합니다. 실제 서비스 172일 및 신인왕·MVP·투수상 결과가 있어야 PPI 추가지명을 부여합니다. 원본 수상 계산 연결은 별도로 확인합니다.'],
['DP2 · PPI 추가지명 제외','가상 선수에게 실제 외부 매체 순위가 없으므로 PPI만 제외합니다. 기본 지명, 실제 발생한 QO·CB·미계약 보상 지명은 유지하며 규칙 화면에 제외 사실을 표시합니다.']]],
['공식 일정과 구현 경계',[
['연도 이동 템플릿','2026년 드래프트 7월 11~12일, 일반 계약 마감 7월 27일 오후 5시(미 동부시간)를 선택한 연도로 옮깁니다. 대학 자격을 소진한 선수 등 예외는 별도 기록으로 구분합니다. 과거 경력용 S15 계약일을 실시간 계약일로 복사하지 않습니다.'],
['이미 분리 구현한 계산','추첨 6팀 선정, 연속 당첨 제한, 계약금 풀·세금 경계, 국제 사전 등록·기간·거래 한도, QO 보상 구분과 CB 연도 교대는 독립 모듈과 테스트로 확인했습니다. 이 비교표의 미확정 선택지를 자동 채택했다는 뜻은 아닙니다.']]]
],sources:'근거 자료'},
en:{title:'Amateur markets and 32-club expansion rules',status:'DL1 approved · Other options remain proposals until selected.',intro:'The game will have a live 20-round domestic draft and international signing market. Original player abilities and negotiation responses are retained. Official 2026 rules are separated from new settings needed for 32 clubs.',sections:[
['1. Lottery for 20 non-playoff clubs',[
['DL1 · Approved','Append weights of 1 for ranks 19 and 20 to the official 18 weights, then normalize the total of 1,002. Each of the worst three clubs starts at 16.4671%; the last two each start at 0.0998%. Keep six lottery picks, consecutive-win restrictions and the earliest standard pick of 10 for ineligible clubs. Renormalize after excluding ineligible clubs.'],
['DL2 · Alternative','Give all 20 clubs equal weight: 5% each before exclusions. This substantially reduces the advantage of a worse record.']]],
['2. First draft positions for new clubs',[
['DE1 · Last until a major record exists','Without a completed prior major season, the two new clubs receive standard positions 31 and 32 in every round. A saved draw sets their first relative order; reverse it next year. Use the same order throughout each draft. This covers both the E1 preparation-year draft and first-major-year draft. Use actual records after the first major season ends.'],
['DE2 · Treat as joint worst','Without a major record, place the two new clubs alongside the worst incumbent for the three highest lottery weights. New clubs pick first in rounds 2–20. This offers stronger expansion assistance and is a fictional game rule.'],
['Historical evidence','In 1996, the two new clubs selected 29th and 30th after 28 incumbents. Verified later rounds in 1998 also placed them 29th and 30th. Compensation and free-agent forfeitures changed overall numbers; these historical agreements do not supply a 2026 lottery rule.']]],
['3. Expanded bonus-slot values',[
['DS1 · Keep overall-pick values','Use the official 2026 values for overall selections 1–313. Additional selections beyond 313 within the first ten rounds use the published minimum of $191,900. Do not copy real clubs’ forfeitures.'],
['DS2 · Stretch the value curve','Stretch the 313 published values proportionally across the finalized first-ten-round pick count, including supplemental picks. Interpolate and round to $100. Keep the first $11,350,600 and final $191,900 values. Middle picks and total spending are higher than DS1.'],
['Shared official rules','Twenty rounds × 32 clubs gives 640 standard selections. Compensation, competitive-balance and PPI picks add selections; forfeitures and passes affect the total. Unsigned first-ten-round picks remove their slots from the pool. For later-round and undrafted players, only the bonus amount above $150,000 counts against the pool.']]],
['4. Revenue-sharing and competitive-balance classes',[
['DC1 · New clubs receive support','Map the 15 original 2026 competitive-balance recipients to the corresponding fictional clubs as fixed game classifications. Both new clubs are payees and begin with CB-B picks. Alternate A/B annually afterward.'],
['DC2 · New clubs use the ordinary category','Keep the same incumbent classifications. New clubs are non-payees and receive no CB pick. Their lottery restrictions and QO forfeitures follow that category.'],
['Boundary','This classification does not invent revenue-sharing cash receipts. CBT-payor status comes from actual prior game payroll calculations; real clubs’ CBT penalties are not copied.']]],
['5. International bonus pools',[
['DI1 · Published unpenalized tiers','Use $6,679,200 ordinary / $7,357,100 previous CB-A / $8,034,900 previous CB-B as fixed game starting allocations. Then apply only simulated QO deductions and redistribution. The published figures already contain real-world redistribution, so this is a game calibration rather than an exact reconstruction of raw official allocations. A new club without a prior CB selection starts at the ordinary amount.'],
['DI2 · Equal base allocation','Give every club $6,440,000, then apply simulated QO deductions and redistribution. This amount is derived from published penalized totals. It is simpler and omits real CB-based differences.'],
['Shared official rules','The signing period is January 15–December 15, with registration by the preceding November 1. Bonuses of $10,000 or less are exempt; a $10,001 bonus counts in full. No spending beyond the pool. Cumulative incoming trades are capped at 60% of the original allocation; trades use $250,000 increments except a club’s entire remainder.']]],
['6. Candidate supply and fictional eligibility records',[
['DG1 · 1.5 candidates per pick','Generate original-source players until domestic eligibility covers at least 1.5 times the final pick count and international candidates reach at least 20 per club. Before compensation, 32 clubs imply at least 960 domestic and 640 international candidates. Preserve N1/R95/Q1 and abilities. Do not delete excess candidates of another residency to force the quotas.'],
['DG2 · Larger market','Use two domestic candidates per pick and at least 30 international candidates per club. This expands choice and save size without boosting ability distributions.'],
['Records to review together','Record fictional international registration on the previous November 1. Keep adult ages from the original generator; this does not add generated 16-year-olds. Proposed remaining college eligibility: source graduates 0 years, early entrants 1, junior college 2, high school 4; common fall enrollment date September 1. These are game assumptions with no real school names. Record ordinary medical clearance explicitly; do not invent random illnesses or doping incidents.']]],
['7. Bonus demands and negotiation',[
['DB1 · Slot-based demands','Domestic rounds 1–10 request the assigned slot; rounds 11–20 and undrafted players request $150,000. International prospects use the domestic slot corresponding to public rank, bounded between $10,000 and $3,000,000. Connect original personality/difficulty negotiation responses using consistent currency units.'],
['DB2 · International demand tiers','Domestic demands follow DB1. International public-rank percentiles request: top 1% $2,500,000; next 4% $1,000,000; next 15% $250,000; the rest $10,000. Preserve original negotiation responses. These demands are proposals, not official salaries.'],
['Selection is separate from signing','A pick does not immediately create a contract, salary or professional activity. Save the actual signing date and amount. The original Korean slot formula can produce negative values with 32 clubs and will not be reused for American slots.']]],
['8. Capacity and PPI',[
['Proposed capacity handling','Keep the approved 175 assigned players. Unsigned draft rights are negotiation rights outside that count. A signing that would exceed 175 first requires an explicit release or other approved transaction. AI cuts based on public valuations also require an approved policy; players are never silently released.'],
['DP1 · Fictional public prospect list','Replace the actual two-of-three media top-100 requirement with one in-game published top 100 based on original public future value. Break ties by public current value, then saved draw. Award PPI picks only with actual 172-day service and eligible Rookie of the Year, MVP or pitching-award results. The original awards calculation still needs an integration review.'],
['DP2 · Exclude PPI picks','Exclude only PPI because fictional players lack real external rankings. Keep standard selections and actual QO, CB and unsigned-pick compensation. Disclose this exclusion on the rules screen.']]],
['Official dates and implementation boundary',[
['Shifted-year template','Move the 2026 July 11–12 draft and ordinary July 27, 5 p.m. Eastern signing deadline to the selected year. Record exceptions such as exhausted college eligibility separately. Never use historical S15 dates as live signing dates.'],
['Independent calculations already implemented','Separate modules and tests cover six lottery winners, consecutive-win restrictions, bonus pools and tax boundaries, international registration/windows/trade caps, QO categories and annual CB alternation. This does not adopt any unconfirmed proposal above.']]]
],sources:'Source documents'},
ja:{title:'新人市場と32球団の拡張ルール',status:'DL1は確定 · その他は選択されるまで比較案です。',intro:'20ラウンドの国内新人ドラフトと国際契約市場を実装します。選手能力と交渉反応は原作を維持します。2026年の公式ルールと、32球団向けに必要な追加設定を区別しています。',sections:[
['1. 非進出20球団の抽選',[
['DL1 · 確定','公式18枠の重みに19・20位の重み1ずつを加え、合計1,002で正規化します。最下位3球団は各16.4671%、最後の2球団は各0.0998%です。抽選6枠、連続当選制限、抽選対象外球団の通常指名は最短でも10番という制限を維持します。対象外球団を除いて確率を再計算します。'],
['DL2 · 比較用','20球団を同じ重みにします。対象外がなければ各5%です。低勝率球団の優位が大きく縮小します。']]],
['2. 新球団の最初の指名順位',[
['DE1 · メジャー成績ができるまで最後','前年度のメジャー成績がない新2球団は、各ラウンドの通常31・32番を受け取ります。最初の相対順は保存される抽選で決め、翌年は逆順にします。同じ年は全ラウンドで同順です。E1準備年と初メジャー年の両ドラフトに適用し、初メジャー年が終わってから実際の成績を使います。'],
['DE2 · 同率最下位扱い','成績がない間は新2球団と既存の最下位球団に上位3枠の抽選重みを与えます。2〜20ラウンドは新2球団が先に指名します。支援が強いゲーム用の設定で、実在の拡張ルールではありません。'],
['過去の資料','1996年の新2球団は既存28球団の後、全体29・30番でした。1998年も確認できる後半ラウンドは29・30番です。補償指名とFA契約による没収で全体番号が変わっており、当時の協定を2026年の抽選ルールと同一視しません。']]],
['3. 契約金スロットの拡張',[
['DS1 · 全体指名番号の金額を維持','2026年公式の全体1〜313番の金額を使用します。10ラウンド以内の追加指名が313番を超えた場合は、公表表の最低額191,900ドルです。実在球団の指名権没収はコピーしません。'],
['DS2 · 金額曲線を比例拡張','補償・追加指名を確定した1〜10ラウンドの指名総数に、313個の公式金額曲線を比例拡張し、100ドル単位で丸めます。最初の11,350,600ドルと最後の191,900ドルは維持します。中間の指名額と総支出はDS1より増えます。'],
['共通の公式ルール','基本は20ラウンド×32球団＝640指名です。補償・戦力均衡・PPI指名を追加し、没収・指名放棄を反映するため、最終人数は必ず640人とは限りません。10ラウンド以内の未契約選手の枠はプールから除きます。11ラウンド以降と未指名選手は150,000ドル超過分だけがプール対象です。']]],
['4. 収益分配と戦力均衡の区分',[
['DC1 · 新球団も支援対象','既存30球団は、2026年の公式戦力均衡対象15球団に対応する架空球団を固定区分として使います。新2球団も収益分配受給扱いにし、最初の追加指名はCB-Bから始めます。以後A/Bを毎年交代します。'],
['DC2 · 新球団は一般区分','既存球団はDC1と同じ区分です。新2球団は非受給扱いで、CB追加指名はありません。連続当選制限とQO契約時の指名権没収も、この区分に従います。'],
['適用範囲','この区分を理由に、存在しない収益分配の現金収入は作りません。CBT納付扱いはゲームで実際に計算した前年の給与に基づき、実在球団のCBT処分はコピーしません。']]],
['5. 国際契約金プール',[
['DI1 · 公表済み非処分3区分','一般6,679,200ドル／前年CB-A 7,357,100ドル／前年CB-B 8,034,900ドルをゲームの固定開始額とします。その後、ゲーム内で発生したQO減額と再分配だけを適用します。公表値には現実の再分配が含まれるため、公式の原配分の完全再現ではなくゲーム用基準です。前年CB記録のない新球団は初年に一般額を使います。'],
['DI2 · 全球団同じ基本額','全球団に6,440,000ドルを与え、ゲーム内のQO減額・再分配を適用します。この額は公表された処分後の金額から逆算した値です。単純ですがCB区分による増額は省略します。'],
['共通の公式ルール','契約期間は1月15日〜12月15日で、前年11月1日までの登録が必要です。10,000ドル以下はプール対象外ですが、10,001ドルなら全額を差し引きます。枠を超える契約はできません。譲受累計は原額の60%まで、取引単位は250,000ドルです。残額全部の譲渡は単位制限の例外です。']]],
['6. 候補者数と架空の資格記録',[
['DG1 · 指名数の1.5倍','国内資格候補が最終指名数の1.5倍以上、国際候補が球団当たり20人以上になるまで原作生成器を使います。補償前の32球団では国内960人・国際640人以上です。N1・R95・Q1と能力を維持し、余った別地域資格の候補を削除して比率を合わせません。'],
['DG2 · より広い候補市場','国内は指名数の2倍、国際は球団当たり30人以上です。選択肢と保存容量が増えますが、能力分布は強化しません。'],
['一緒に検討する記録','国際候補には前年11月1日の架空登録を記録します。原作生成器の成人年齢を維持し、16歳選手の新規生成は含みません。大学の残存資格は原作の卒業0年・早期進出1年・短大2年・高校4年、共通の秋学期開始日は9月1日と提案します。すべてゲーム上の仮定で、実在校名は使いません。通常の健康確認を明示的に記録し、無作為の病気や薬物事件は作りません。']]],
['7. 新人の契約金要求と交渉',[
['DB1 · スロット基準','国内1〜10ラウンドは指名スロット額、11〜20ラウンドと未指名選手は150,000ドルを要求します。国際候補は公開評価順位に対応する国内スロットを参考に、10,000〜3,000,000ドルに制限します。原作の性格・難易度による交渉反応を同一通貨単位で接続します。'],
['DB2 · 国際候補の段階別要求','国内はDB1です。国際候補は公開評価上位1%が2,500,000ドル、次の4%が1,000,000ドル、次の15%が250,000ドル、残りは10,000ドルを要求します。原作の交渉反応を維持します。公式給与ではなく提案値です。'],
['指名と契約は別','指名だけで契約・給与・プロ活動記録は発生しません。実際の契約日と金額を保存します。原作の韓国型スロット式は32球団では一部が負数になるため、米国型には流用しません。']]],
['8. 定員とPPI',[
['定員処理の提案','確定済みの配属175人を維持します。未契約の指名権は定員外の交渉権です。契約で175人を超える場合は、先に戦力外などの明示的な整理判断を求めます。AIの公開評価による整理方針も別途確定し、選手を無断で放出しません。'],
['DP1 · 架空の公開有望株順位','実際の3媒体中2媒体以上で上位100人という条件を、原作の公開将来評価によるゲーム内上位100人の公示に置き換えます。同点は公開現在評価、保存抽選の順で解決します。実際の172日サービスと新人王・MVP・投手賞の対象結果がある場合だけPPI指名を付与します。原作の表彰計算との接続は別途確認します。'],
['DP2 · PPIのみ除外','架空選手には実在の外部順位がないため、PPIだけを除外します。基本指名と実際に発生したQO・CB・未契約補償は維持し、ルール画面に除外を明記します。']]],
['公式日程と実装範囲',[
['年を移すテンプレート','2026年の7月11〜12日ドラフト、通常契約期限7月27日午後5時（米東部時間）を選択年へ移します。大学資格を使い切った選手などの例外は別記録です。過去経歴用S15を実際の契約日として使いません。'],
['独立実装済みの計算','抽選6球団、連続当選制限、契約金プール・税率境界、国際登録・期間・譲受上限、QO区分、CBの年次交代は独立モジュールとテストで確認しました。未確定案を採用した意味ではありません。']]]
],sources:'根拠資料'}
};
text.ko.status='DL1·DS1·DE3 확정 · 나머지는 비교안이며 선택 전 적용하지 않습니다.';
text.en.status='DL1, DS1 and DE3 approved · Other options remain proposals until selected.';
text.ja.status='DL1・DS1・DE3は確定 · その他は選択されるまで比較案です。';
text.ko.sections[1][1].splice(0,2,
 ['DE3 · 확정','첫 신인 드래프트는 20라운드 모두 사용자 팀이 첫 번째, 컴퓨터 신생팀이 두 번째로 지명합니다. 그 뒤 기존 구단 순서가 이어집니다. 별도의 우선 2명·2라운드 뒤 5명 추가 지명은 넣지 않습니다.'],
 ['E1 준비 시즌 이후 두 번째 드래프트 · 확인 중','두 번째 드래프트 때에도 신생팀의 완료된 메이저 성적이 없습니다. DE4-A는 각 라운드 31·32번, DE4-B는 각 라운드 사용자 1·컴퓨터 2번을 유지하는 안입니다. 첫 메이저 시즌을 마친 이후부터는 실제 성적에 따른 일반 순서를 사용합니다.']);
text.en.sections[1][1].splice(0,2,
 ['DE3 · Approved','In the first amateur draft, the user club picks first and the computer expansion club second in all 20 rounds, followed by incumbents. Do not add the Korean system’s separate two priority picks or five extra picks after round two.'],
 ['Second draft after E1 preparation · Pending','The new clubs still lack a completed major season. DE4-A places them 31st/32nd in every round; DE4-B retains user first/computer second in every round. Once the first major season is completed, use ordinary ordering based on actual records.']);
text.ja.sections[1][1].splice(0,2,
 ['DE3 · 確定','初回の新人ドラフトは20ラウンドすべて、ユーザー球団が1番、コンピューター新球団が2番で、その後に既存球団が続きます。韓国型の別枠優先2人や2ラウンド後の追加5人は加えません。'],
 ['E1準備年後の2回目 · 確認中','2回目も新球団には完了済みメジャー成績がありません。DE4-Aは各ラウンド31・32番、DE4-Bは各ラウンドでユーザー1番・コンピューター2番を維持します。初メジャー年が完了した後は、実際の成績による通常の順番を使います。']);
text.ko.sections[2][1][0][0]='DS1 · 확정 · 전체 지명 번호 유지';
text.en.sections[2][1][0][0]='DS1 · Approved · Keep overall-pick values';
text.ja.sections[2][1][0][0]='DS1 · 確定 · 全体番号の金額を維持';
text.ko.status='DL1·DS1·DE3·준비기간 우선순위·DC1·DI1·DG1 확정 · 그 밖의 항목은 비교안입니다.';
text.en.status='DL1, DS1, DE3, preparation priority, DC1, DI1 and DG1 approved · Other items remain proposals.';
text.ja.status='DL1・DS1・DE3・準備期間優先・DC1・DI1・DG1は確定 · その他は比較案です。';
text.ko.sections[1][1][1]=['창단 연도부터 참가 · 확정','창단 연도 7월부터 참가하며, 준비 기간과 첫 메이저 시즌의 드래프트까지 매 라운드 사용자 1·컴퓨터 2순위를 유지합니다. 추가 지명은 없습니다. 겨울에는 기존 신인 계약자를 보존하고, 확장 지명 35명과 합쳐 175명까지 부족한 자리만 R1으로 보강합니다.'];
text.en.sections[1][1][1]=['Enter in the founding year · Approved','Participate from July of the founding year. Keep user first/computer second in every round throughout preparation and the first-major-year draft, without extra picks. Preserve summer signings in winter; after 35 expansion acquisitions, use R1 only for the remaining vacancies up to 175.'];
text.ja.sections[1][1][1]=['創設年から参加 · 確定','創設年7月から参加し、準備期間と初メジャー年のドラフトまで毎ラウンドでユーザー1番・コンピューター2番を維持します。別枠追加指名はありません。冬は夏の契約選手を保持し、拡張指名35人を加えて175人まで不足分だけR1で補充します。'];
for(const [lang,word] of [['ko','확정'],['en','Approved'],['ja','確定']])for(const [section,code] of [[3,'DC1'],[4,'DI1'],[5,'DG1']])text[lang].sections[section][1][0][0]=code+' · '+word+' · '+text[lang].sections[section][1][0][0].split(' · ').slice(1).join(' · ');
text.ko.sections[3][1].push(['메이저 성적 없는 CB 순서 · 확인 중','신생팀의 첫 경쟁균형 추가라운드는 비교할 이전 메이저 승률이 없습니다. 기존 구단의 승률 순서 앞에 사용자·컴퓨터를 둘지, 뒤에 둘지는 별도 확인합니다.']);
text.en.sections[3][1].push(['CB order without a major record · Pending','The new clubs have no prior major winning percentage for their first competitive-balance round. Separately confirm whether user/computer precede or follow incumbents ordered by record.']);
text.ja.sections[3][1].push(['メジャー成績のないCB順 · 確認中','最初の戦力均衡追加ラウンドでは新球団に前年メジャー勝率がありません。成績順の既存球団の前か後にユーザー・コンピューターを置くか、別途確認します。']);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const refs=[['MLB / MLBPA CBA 2022–2026','https://www.mlbplayers.com/_files/ugd/4d23dc_d6dfc2344d2042de973e37de62484da5.pdf'],['2026 Draft / Competitive Balance','https://www.mlb.com/news/mlb-draft-competitive-balance-rounds-set-for-2026'],['2026 Draft slot values','https://www.mlb.com/news/mlb-draft-2026-bonus-pool-pick-values'],['2026 International signing period','https://www.mlb.com/milb/news/mlb-international-prospects-signing-day-2026'],['2026 PPI','https://www.mlb.com/news/prospect-promotion-incentive-faq'],['MLB-authored Major League Rules 2024 (third-party mirror)','https://phuturephillies.com/wp-content/uploads/2025/09/2024-major-league-rules.pdf']];
const css='@font-face{font-family:Pretendard;src:url("fonts/PretendardVariable.woff2")}@font-face{font-family:PretendardJP;src:url("fonts/PretendardJPVariable.woff2")}*{box-sizing:border-box;font-family:Pretendard,PretendardJP}html{color-scheme:dark}body{margin:0;background:#101822;color:#e8edf3;padding:32px}main{max-width:1120px;margin:auto}nav{display:flex;gap:8px;position:sticky;top:0;padding:12px 0;background:#101822;z-index:1}button{background:#233348;color:#fff;border:1px solid #50637b;border-radius:8px;padding:10px 18px;font-size:16px;cursor:pointer}button[aria-pressed=true]{background:#3c5879;border-color:#98bceb}h1{font-size:30px}h2{font-size:21px}section{background:#172332;border:1px solid #334358;border-radius:12px;padding:20px;margin:24px 0}table{border-collapse:collapse;width:100%;line-height:1.75}th,td{padding:14px;text-align:left;vertical-align:top;border-top:1px solid #334358}th{width:27%;font-weight:650}.status{color:#eecf83}p{line-height:1.8}a{color:#b4d1ff;overflow-wrap:anywhere}li{margin:10px 0}[hidden]{display:none}@media(max-width:650px){body{padding:14px}h1{font-size:25px}th,td{display:block;width:100%}td{border:0;padding-top:0}section{padding:12px}}';
const articles=Object.entries(text).map(([locale,t])=>`<article lang="${locale}"${locale==='ko'?'':' hidden'}><h1>${esc(t.title)}</h1><p class="status">${esc(t.status)}</p><p>${esc(t.intro)}</p>${t.sections.map(([title,rows])=>`<section><h2>${esc(title)}</h2><table><tbody>${rows.map(([head,body])=>`<tr><th scope="row">${esc(head)}</th><td>${esc(body)}</td></tr>`).join('')}</tbody></table></section>`).join('')}<section><h2>${esc(t.sources)}</h2><ul>${refs.map(([label,url])=>`<li><a href="${esc(url)}">${esc(label)}</a></li>`).join('')}</ul></section></article>`).join('');
const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>신인 시장과 32구단 확장 규칙</title><style>${css}</style></head><body><main><nav aria-label="Language"><button data-lang="ko" aria-pressed="true">한국어</button><button data-lang="en" aria-pressed="false">English</button><button data-lang="ja" aria-pressed="false">日本語</button></nav>${articles}</main><script>document.querySelectorAll('[data-lang]').forEach(b=>b.onclick=()=>{document.documentElement.lang=b.dataset.lang;document.querySelectorAll('[data-lang]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('article').forEach(a=>a.hidden=a.lang!==b.dataset.lang)})</script></body></html>`;
fs.writeFileSync(out,html,'utf8');console.log(out);
