# NPB 계약·FA·통화 흐름 사전 점검

2026-11-06. 4단계 검증 중 읽기 전용으로 조사했다. 아래는 **5단계 변경 제안**이며 아직 적용하지 않았다. 사용자 확정 정책은 기존 2026 A/B 인적·금전 보상 고정, 외국인 등록5/벤치4(신생2시즌6/4), 팜전용 구단을 제외한14산하팀5/5/4다. KBO golden·SIM_VERSION·동결 디렉터리는 변경하지 않는다.

## 먼저 해결할 문제

| 위치·함수 | 관찰한 동작 | NPB에 필요한 변경 |
|---|---|---|
| `userclub.ts:yearlyGrant` | 연봉예산을 `salaryCapFor(next) / salaryCapFor(start+1)`로 키운다 | NPB 무상한은 `Infinity/Infinity`라 NaN이다. 상한 없는 프로필의 예산 성장계수는 명시적1로 처리. KBO 식·연산순서는 그대로 유지 |
| `contracts.ts:foreignContract`, `posting.ts:post` 등 | 저장 금액 환산에 `MANWON_PER_USD=0.14` 사용 | NPB 저장 단위는 만엔이다. 프로필의 USD 환산값을 호출 시점에 읽어야 한다 |
| `finance.ts:demotionCut` | 한국형 3억원 이상 선수의 강등 감봉을 항상 실행 | 감봉 정책이 없는 NPB는0. NPB는 반대로 1군 최저액 부족분을 등록일 기준으로 추가 지급 |
| `offseason.ts:closeSeason`의 서비스 누적 | 연간 등록일을 전부145일 단위로 변환 | NPB는 시즌별 최대145일까지만 서비스에 합산. 급여용 실제 등록일은 그대로 보존 |
| `offseason.ts:faSeasonsFor` | 대학만7년, 나머지8년 | NPB 사회인도7년.2007년 이후 입단 조건을 프로필 정책으로 처리 |
| `fa.ts:abroadDeal` | 국내FA 대상이면 바로 해외 제안을 검토 | NPB 최초 해외FA9년·재취득4년을 별도로 검사. `seasonsOverseas`는 현재 소비자가 없다 |
| `posting.ts:post`, `fa.ts:abroadDeal` | MLB 실패 시 일본 진출 대체 경로 | NPB 프로필의 허용 해외 목적지는MLB만. 현재 경로면 일본 선수가 자기 리그를 해외 리그로 떠난다 |
| `posting.ts:postingCandidates` | `postedIn`이 있으면 영원히 제외 | NPB 포스팅 실패 후 다음 겨울 재신청 가능. 같은 겨울 중복만 차단 |
| `market.ts:faGrades` | 최근3년 연봉 평균·구단/리그 동시 순위 | NPB는 직전 연봉·구단 내 국내선수 순위, 동일 연봉은 등록일·나이 비교.35세 면제는 사용자 선택의 구제도 고정에 넣지 않음 |
| `fa.ts:outside`, `checkRound` | C등급도 외부FA 영입수에 포함 | NPB는A/B만 제한에 포함. 입찰 검사·CPU 입찰·체결 카운터에 같은 판정 사용 |
| `fa.ts:signTalk`, `market.ts:compensationCash` | 재FA의 반복 보상 감액이 없다 | 체결 전 반복FA 여부를 캡처하여 금전액만0.5배. 인적보상1명·보호28명은 유지 |
| `fa.ts:openMarket/signTalk` | 신생팀FA 자동 보상면제를 KBO 창단 흐름에서 상속 | NPB의 승인된 확장안에는 이 면제가 없다. 공용 확장 정책에 명시한 경우만 면제 |
| `contracts.ts:renewSalary` | 성적 저하 때40~60% 감액 가능 | NPB 동의 없는 감액은 전년1억엔 이하25%, 초과40%까지. 최종 반올림 이후에도 하한 보장 |
| `contracts.ts:rookieContract`, `season.ts:registerDevelopment`, `entry.ts:registerPlayer` | 육성 계약도 일반 최저연봉을 사용하거나 전환 후 급여를 그대로 둠 | 육성 최저와 지배하 최저를 분리하고 전환 시 급여 하한을 검사 |

`posting.windowDays`는 현재 자료 외 실행 소비자가 없다.45일 시장을 실제 날짜별로 재현했다고 주장할 수 없으며, 기존 단일 오프시즌 결정 방식의 처리 기간으로 연결할지 실제 대기 상태를 추가할지 범위를 명시해야 한다. 마지막 방식은 저장 구조에 영향을 줄 수 있다.

## 최소 공용 정책 제안

NPB라는 리그 ID를 여러 소비자에 검사하는 대신 기존 타입에 작은 데이터 항목을 추가한다. 아래 이름은 제안이다.

1. `LeagueCurrency.storagePerUSD: number`: KBO0.14, NPB는 별도 고정 게임 환율. `storedFromUsd`/`usdFromStored`를 공용 접근 함수로 만들고 프로필을 매번 읽는다. `MANWON_PER_USD`는 KBO 표시 모듈과 기존 공개 API에 보존할 수 있지만 공용 계약에는 쓰지 않는다.
2. `FreeAgencyRules` 보조 항목: `salaryRankYears`, `rankTies`, `collegeCategories`, `collegeEntryFrom`, `annualCreditLimit`, `repeatCompensationMultiplier`, `externalLimitGrades`, `overseasEligibility`. KBO는 기존 값과 연산 순서를 명시적으로 유지하고 NPB는 이미 조사한 값을 넣는다.
3. `PostingRules` 보조 항목: `destinations`, `retry: 'once' | 'next-winter'`. NPB의 동의는 현재 사용자 선택/CPU 승인 흐름을 사용하고 무제한 구단 수는 유한 후보 목록에만 적용한다.
4. 급여 정책: `renewalReduction?: {threshold, atOrBelow, above}`, `developmentMinimum`, `firstTeamSupplement?: {annualMinimum, divisor}`, `demotionCut?: {from, divisor, share}`. 숫자는 프로필에서만 읽는다. NPB 보조급여는 `min(1600-salary, (1600-salary)*days/150)`의 비음수액이며 실제 등록일 기준으로 산출한다. 중복 정산 방지 원장 키가 필요하다.
5. 가격 모델: 기존 WAR·나이·공개평가 곡선과 협상 난수는 보존하고 **금액 계수와 반올림 단위만** 리그 모델로 옮긴다. `SALARY`의 금액계수, `FA.price`, 계약금 구간, 신인 슬롯표를 독립 NPB 자료로 둔다. 환율과 연봉 시장 크기 보정을 같은 변수로 묶지 않는다.
6. 확장FA 정책: `compensationExempt: boolean`을 공용 `ExpansionTerms`에 추가하고 KBO는기존true, NPB는false로 명시한다. 사용자가 승인하지 않은 별도 면제를 만들지 않는다.

추가 필드는 KBO 세이브에 쓰지 않는 프로필 자료다. 반복FA에 필요한 `FaQueueItem.cashMultiplier?`만 NPB 큐에 선택적으로 저장하면 기존 KBO 큐 바이트를 유지할 수 있다. 대신 `signTalk`에서 `lastFreeAgencyAt`을 갱신하기 **전에** 값을 캡처해야 한다. 이후 큐가 결정될 때 현재 선수 필드만 읽으면 첫FA도 반복으로 오판한다.

## 금액 모델의 확인 근거와 검증 방식

NPB 일반 최저420만엔·1군1600만엔은 협약 근거이고, 서비스 급여와 계약 급여를 구분한다. [2026 선수회 공식 조사](https://jpbpa.net/2026/04/27/13002/)는 회원 지배하713명의 평균5216만엔·중앙값2000만엔을 보고한다. 외국인·육성을 포함한 전체 조직 평균과 직접 비교하면 안 된다. [공식 조사 상세](https://jpbpa.net/2026rr/)도 함께 보관한다.

제안 절차는 기존 생성기의 능력·WAR·나이를 그대로 생성한 뒤, 국내 지배하 선수 표본에서 금액 계수만 조정하여 위 평균·중앙값의 규모를 확인하는 것이다. 공식 통계에 맞춘다는 이유로 선수 능력이나 명단을 변경하지 않는다. 기본 최저420·육성240·실제1군 추가급여1600/150을 독립 적용하고, 동일 종자 반복 시 동일 결과를 확인한다. 고정 환율의 예시는150JPY/USD(저장0.015/USD)이지만 **실시간 환율이 아닌 게임용 가정 제안**이며, 이 조사 문서만으로 런타임에 채택하지 않았다.

공용 `SALARY`, `FA`, `FINANCE`의 모든 수치를 단순히 만엔으로 읽으면 한국 모델의 금액 크기가 그대로 남는다. USD 환산을 고쳐도 이 문제는 해결되지 않는다. 연간 현금·급여예산·구단주 지원·관중 단가·직원비·시설비는 NPB 명시적 모델이 필요하며, 재정 모델과 단계10 장기 검증에서 함께 점검한다. 상한이 없다는 이유로 CPU 예산을 무제한으로 만들지 않는다.

## 정확한 변경 범위 제안

- 통화 환산: `contracts.ts`, `offseason.ts`, `posting.ts`, `foreignfa.ts`, `foreigncap.ts`, `expansion.ts`, `userclub.ts`, `ui/format.ts`. `rules/profiles/kbo-currency.ts`는 기존 표시값과 산술 그대로 두어도 된다.
- FA 등급·영입 제한·보상: `market.ts`, `fa.ts`, `offseason.ts`, `faclock.ts`, `foreignfa.ts`, `userclub.ts`. `compensationCash`를 부르는 큐·CPU·사용자 경로 모두 같은 반복 배율을 써야 한다.
- 연간 급여·등록: `contracts.ts`, `finance.ts`, `season.ts`, `entry.ts`, `userclub.ts`, `offseason.ts`. 육성→지배하 전환과1군 보조급여를 각각 처리한다.
- 해외 이동: `posting.ts`, `fa.ts`, 필요 시 `abroad.ts`와 `returnees.ts`의 목적지/본래리그 가정도 검사한다. `src/leagues/us/**`는 수정하지 않는다.
- 서비스 특례는 `season.ts:countDays`와 `offseason.ts:closeSeason`에서 등록일·서비스 인정일·급여일을 혼동하지 않아야 한다. 현재 부상자 명단·국가대표 이탈을 모두 등록일에 포함하는 것은 NPB 조사 규정과 동일하지 않다. 최대60일 부상 특례·전년도145일 자격은 별도 테스트 대상이다.

## 필요한 회귀 검사

- KBO 동일 종자 golden·projection·계약 계산 결과·세이브 바이트 보존, 신규 RNG 호출 없음.
- NPB USD100만 계약과 이적료의 정확한 만엔 환산; KBO의 기존0.14 결과 유지.
- NPB 연봉10000 경계의25%/40% 하한, 반올림 후 하한, 육성240→지배하420 전환.
- 시즌200등록일에서도 서비스1년만 추가; 부분시즌70+80일은1년5일. 실제 급여일200은 보존.
- 국내7/8년과 해외9년, 사회인7년, 반복FA4년; 국내FA 시점에 해외로 빠지지 않음.
- 전년도 급여가3년 평균과 반대인 선수의 NPB 등급, 동액 동률, C의 영입수 제외, 재FA 현금0.5와 인적보상 유지.
- 포스팅 실패 다음 겨울 재시도, 같은 겨울 차단, NPB 자기리그 해외 이동0건.
- 무상한 프로필의 다음해 예산·회계 결과가 모두 유한하고, NPB에 한국형 강등 감봉0건.

4단계는 자료와 프로필 등록만 검증한다. 위 항목을 실제 적용·통과하기 전에는 NPB 계약·재정·FA가 정상 작동한다고 보고하지 않는다.
