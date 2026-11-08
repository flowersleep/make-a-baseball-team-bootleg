# 리그 프로필 작업 인계서 (KBO · NPB · MLB)

작성: 2026-11-06 · 기준 커밋: `league-profile` 브랜치 `8fff8e7`

이 문서 하나로 작업을 이어받을 수 있게 썼습니다. 먼저 끝까지 읽고 시작하세요.

> 2026-11-06: 3단계 이후의 전체 작업과 결정 적용값은 [LEAGUE-PROFILE-ROADMAP.md](LEAGUE-PROFILE-ROADMAP.md)가 이 문서의 6~7장을 대체합니다.

## 1. 목표

이 게임(KBO 신구단, 2.0.77)의 **창단 → 선수단 구성 → 2군 → 1군 → 시즌 → 포스트시즌 → 오프시즌 흐름과 화면을 그대로 쓰면서**, NPB와 MLB 시나리오도 같은 규칙과 진행으로 플레이할 수 있게 만듭니다.

리그마다 다른 것은 "리그 프로필"(숫자와 규정)만 바꿔서 처리합니다. 리그별로 별도 시스템을 새로 만들지 않습니다.

카스페나 3D 중계(`src/match/`)는 공용 경기 엔진의 기록을 그리므로, 프로필이 생기면 모든 리그에서 쓸 수 있어야 합니다.

## 2. 작업 위치

| 항목 | 경로 |
|---|---|
| 작업 worktree (여기서 작업) | `C:\Users\ywoo0\Documents\Codex\2026-10-25\new-chat\work\port-project-profile` (브랜치 `league-profile`) |
| 원래 폴더 | `...\work\port-project` (브랜치 `main`, 기준 커밋 `7553f5c` 그대로) |
| node_modules | worktree의 `node_modules`는 `port-project\node_modules`로 연결된 junction입니다. `npm ci`를 다시 하지 마세요 |

`main`에는 아직 병합하지 않았습니다. 병합은 사용자가 정합니다.

## 3. 반드시 지킬 규칙

1. **KBO 결과를 바꾸지 않습니다.** 2단계까지는 동작이 바뀌면 안 됩니다. `tests/league-golden.test.ts`, `tests/golden-projection.test.ts`가 통과해야 하고, `src/core/version.ts`의 `SIM_VERSION`을 올리지 않습니다.
2. **결정성을 유지합니다.** 같은 시드와 같은 선택이면 같은 결과가 나와야 합니다. 난수를 뽑는 순서와 횟수를 바꾸지 마세요.
3. **`src/draftroom/*.js`는 한 글자도 고치지 않습니다.** `tests/draftroom-parity.test.ts`가 원본과 같은지 검사합니다. 이름 생성(`draftroom/names.js`)이나 구단(`draftroom/clubs.js`)을 리그별로 바꿀 때는 리그 계층(`src/league/`) 쪽에서 감싸세요.
4. **규정은 쓸 때마다 읽습니다.** `rules()`, `expansionTerms()`, `scheduleShapes()`(`src/rules/profile.ts`)를 함수 안에서 호출하세요. `const F = rules().freeAgency`처럼 파일 맨 위 상수로 꺼내 두면, 다른 리그 세이브를 불러와도 첫 리그의 값이 남습니다.
5. **KBO 세이브에는 `league` 칸을 쓰지 않습니다.** 값이 없으면 KBO로 읽습니다. 이 칸을 쓰는 순간 기존 세이브와 golden 파일이 달라집니다.
6. **줄바꿈을 보존합니다.** CRLF 파일과 LF 파일이 섞여 있습니다. 스크립트로 일괄 수정할 때는 바이트로 읽고, 원래 줄바꿈으로 되돌려 쓰세요. 한 번 전체가 LF로 바뀌는 사고가 있었습니다.
7. **3개 언어를 모두 채웁니다.** 화면 문구는 한국어·영어·일본어로 모두 넣습니다(`src/i18n/`). 검사는 `npm run i18n:guard`.
8. **미국형 CBT 세부 회계는 동결합니다.** `src/leagues/us/cbt-*` 등은 건드리지도, 지우지도 않습니다. MLB 프로필은 6장의 방식으로 단순화합니다.

## 4. 검증 명령과 기준선

```bash
npx tsc --noEmit
npx vitest run tests/league-golden.test.ts tests/golden-projection.test.ts tests/rules.test.ts tests/league-profile.test.ts   # 빠른 확인
npx vitest run          # 전체 약 10~11분 (리그를 처음부터 생성)
LEAGUE_CACHE=1 npx vitest run tests/<파일>   # 일부만 빠르게 다시 돌릴 때
```

**기준선** (`main` 7553f5c, `league-profile` 8fff8e7 모두 같음):

- typecheck 통과
- 1513개 통과(기준 커밋은 1509개 + 프로필 테스트 4개), 2개 건너뜀
- **기존부터 실패 2개** (환경 관련, 이번 작업과 무관):
  - `tests/desktop-save-integrity.test.ts` › leaves disk I/O errors distinguishable from damaged-save errors
  - `tests/native-catalog.test.ts` › lists current native slots without reading their full payload …

단계마다 "이 2개 외에 새 실패 0개"를 확인하고 커밋하세요.

## 5. 완료한 것 (0~1단계)

2026-11-08 최우선 방향 수정: [범위 재정렬](LEAGUE-PROFILE-REFOCUS-2026-11-08.md)에 따라 KBO의 진행과 화면에 MLB 핵심 규칙을 이식한다. 이전 미국 상세판의 정밀 행정·세무 요구를 새 프로필의 필수 작업으로 확대하지 않는다. 정밀 원계약 원장 초안은 실행 경로에서 제외했고, 기존 시장 화면의 MLB 연결·불필요한 한국형 메뉴를 정리했다. 검사 결과는 STEP8 최신 단위를 따른다.

2026-11-08 추가: 사용자가 보장계약 AAV의 실제 소속일 비례 배분(A)을 확정했다. 배분 순수 함수와 현금 부족 시에도 차감되는 확정 미래 의무/납부·미납 연결을 검증했다. 타입·집중66·빠른792통과/성능전용1건너뜀, KBO·NPB golden 유지. 실제 원계약·연간 세금 소비자와 후속 단위는 STEP8에서 계속한다.

2026-11-08 추가: 공통 트레이드 현금·40인 이전과 룰 5 반환/원소속 응답/R-pay 실제 급여 분담을 연결했다. 타입·빠른783통과/성능전용1건너뜀, 번역critical0/major0, KBO·NPB golden 유지. STEP8 최신 단위와 [현황](LEAGUE-PROFILE-STATUS-2026-11-08.md)에서 방출·CBT·실제 저장 성능을 이어간다.

2026-11-08 추가: 월별 원장·소속 색인·급여 증빙·신인 원장 재사용을 검증했다. 타입·필수빠른762통과/성능전용1건너뜀, KBO·NPB golden과 실제 2027년 최종 상태 유지. 실제 저장 성능은 아직 미달이며 공통 거래/방출의 현금·명단 연결, Rule 5 반환과 연간 세금 소비자가 남았다. [현재 현황](LEAGUE-PROFILE-STATUS-2026-11-08.md)·[STEP8](LEAGUE-PROFILE-STEP8.md)에서 이어간다.

2026-11-08 추가: 비급여일 원장 준비/반영과 신인 당일 가용액 재검사를 개선했다. 타입·집중24·필수빠른757통과/성능전용1건너뜀, KBO·NPB golden 유지. 실제 2027년 결과·저장 바이트 동일, 실제 경력 KBO 대조군의 단일 성능은 아직 미달이므로 [STEP8](LEAGUE-PROFILE-STEP8.md)에서 최적화·잔여 연결을 계속한다.

2026-11-07 추가: 승인된 H-now로 실제 현금 원장 개시·연초 갱신·겨울 종료일 계약을 신규 생성에 연결했다. 30구단 2015·2016 경력 시즌과 오프시즌 검증을 마쳤다. [STEP8](LEAGUE-PROFILE-STEP8.md)의 다음 단위는 실제 계약 지출과 신인 원장이다.

2026-11-07 현재: 실제 원장 보유 상태의 날짜/경기 현금 호출·저장 검증·3언어 월별 화면을 연결했다. 빠른738통과, 집중15통과, KBO/NPB golden 유지. H1 겨울 보강의 전년도 계약일 충돌로 [MLB-HISTORY-CASH-BOUNDARY.md](MLB-HISTORY-CASH-BOUNDARY.md)의 주요 결정을 질문했으며, bootstrap 현금 개시 활성화와 완주 검증은 답변 뒤 계속한다. STEP8 마지막 단위에 남은 연결 범위를 명시했다.

2026-11-07 추가: P15 급여 원장·M2 포함 급여 중복 차감을 검증했다. 빠른732통과/성능전용1건너뜀, KBO/NPB golden·SIM_VERSION·보호271파일 불변. 실제 날짜 연결은 STEP8 최신 단위에서 계속하며, 초기20년 추계 완주와 실제5시즌 현금 검증을 구분한다.

2026-11-07 추가: 사용자 답변 원문을 보존하고 C-month/P15·CBT 지원 범위를 확정했다. 8단계 F-est/B-pay 저장 경계(MLB v3), 서비스 FA 자격, 월별 현금 달력 계산을 연결/검증했으며 빠른670통과·KBO/NPB golden 불변이다. 실제 현금 소비자와 이후 순서는 [LEAGUE-PROFILE-STEP8.md](LEAGUE-PROFILE-STEP8.md) 최신 단위부터 계속한다.

2026-11-06 추가: 6장 2단계도 완료했습니다. 타입 검사·빠른 확인·전체 검사(1513 통과, 기존 실패 2, 건너뜀 2)가 기준선과 같고, golden 및 `SIM_VERSION`은 유지했습니다. 변경 목록과 검증 기록은 [LEAGUE-PROFILE-STEP2.md](LEAGUE-PROFILE-STEP2.md)를 참조하세요. 3단계 이후와 7장 결정은 진행하지 않았습니다.

2026-11-06 추가: 새 ROADMAP 3단계를 완료했습니다. 타입 검사·빠른 확인 54개·전체 검사(1528 통과, 기존 실패 2, 건너뜀 2), KBO golden·SIM_VERSION 보존을 확인했습니다. 자세한 경계와 다음 4단계는 [LEAGUE-PROFILE-STEP3.md](LEAGUE-PROFILE-STEP3.md)를 참조하세요.

2026-11-06 추가: 4단계 NPB 자료·프로필 등록·저장 픽스처를 완료했습니다. FA 2026 고정·산하14팀5/5/4 사용자 결정을 반영했고, 타입 검사·빠른59개·전체1552통과/기존실패2/건너뜀2·번역critical0/major0·KBO 해시 보존을 확인했습니다. [LEAGUE-PROFILE-STEP4.md](LEAGUE-PROFILE-STEP4.md) 이후 5단계 진행 연결을 이어갑니다.

2026-11-07 진행 상태: 5단계는 완료되지 않았다. 웨이버 선수 응답과 CPU 계약 우선순위를 CONTINUE 2장5번에 따라 질문했고, 정원 초과 완주 실패 및 미커밋 진행 소스를 보존했다. 문서 체크포인트와 재개 순서는 [LEAGUE-PROFILE-STEP5.md](LEAGUE-PROFILE-STEP5.md) 참조. 답변 후 5단계를 마치고 6~11단계 연속 진행을 재개한다.

2026-11-07 추가: 5단계 NPB 연간 달력·교섭권/계약·웨이버·육성/포스팅·분배/보상·경제 연결을 완료했다. 타입·단위 검사 및 전체1728통과/기존실패2/건너뜀2, KBO해시/SIM_VERSION/보호271파일 유지와 NPB첫golden을 확인했다. [LEAGUE-PROFILE-STEP5.md](LEAGUE-PROFILE-STEP5.md) 이후6단계 화면 연결을 계속한다.

2026-11-07 추가: 6단계 화면·저장·3언어 연결과 NPB v2 달력/규정 보정을 완료했다. 전체1836통과/기존실패2/건너뜀2, KBO 318화면 비교·해시/SIM_VERSION/보호271파일 유지, 새 창단→첫 시범경기→저장 재개 및 EXE UI 저장·재실행을 확인했다. 증거와 빌드별 범위는 [LEAGUE-PROFILE-STEP6.md](LEAGUE-PROFILE-STEP6.md)에 기록했으며 7단계로 계속한다.

2026-11-07 추가: 7단계 공용·NPB 구장/기상/3D 중계를 완료했다. 전체1888통과/기존실패2/건너뜀2, 최종 빠른108개·3언어33조건, 독립 브라우저 메모리224비교 최대+1.398%와 KBO해시/SIM_VERSION/보호271파일 불변을 확인했다. 최초 측정 실패와 보완 방법·한계는 [LEAGUE-PROFILE-STEP7.md](LEAGUE-PROFILE-STEP7.md)에 보존했다. 8단계 미국형 도시·지구 편성은 미응답 결정을 기다린다.

2026-11-07 결정 대기: 7단계 커밋 d8a5db2 이후 8단계의 도시→리그·4팀 지구 편성 방식과 초기 후보 도시 두 질문이 미응답이다. CONTINUE 2장5번에 따라 선택지·목업·권장안을 [LEAGUE-PROFILE-STEP8.md](LEAGUE-PROFILE-STEP8.md)에 기록했다. 미국형 규칙은 임의 채택하지 않았으며 답변 후 8단계부터 계속한다.

- git 도입과 기준 커밋 (`main` 7553f5c)
- `src/rules/profile.ts`
  - `LeagueId`(`'kbo' | 'npb' | 'mlb'`), `LeagueProfile`, `Widen<T>`
  - `profileOf()`, `leagueProfile()`, `rules()`, `expansionTerms()`, `scheduleShapes()`, `availableLeagues()`
  - 빌드에 없는 리그는 KBO로 대신하지 않고 오류를 냅니다.
- `src/rules/profiles/kbo.ts`: 값을 복사하지 않고 `kbo2026.ts`의 표를 그대로 가리킵니다.
- `src/league/era.ts`: 지금 리그의 id를 `setEra`/`withEra`가 함께 들고, `leagueId()`로 꺼냅니다. 이 파일은 실행 시점에 아무것도 import하지 않습니다(순환 import 방지).
- `LeagueState.league?`를 추가했습니다(`src/league/state.ts`).
- 30개 파일이 `KBO_2026`, `EXPANSION_DEFAULTS`, `ELEVEN_CLUB_SCHEDULE`, `TWELVE_CLUB_SCHEDULE`를 프로필을 거쳐 읽습니다. 파일 맨 위 상수 8개는 함수로 바꿨고, `postentry.ts`의 `ENTRY`는 `entryRules()`가 됐습니다.
- `tests/league-profile.test.ts`를 추가했습니다.
- `src/rules/kbo2026.ts`와 `src/rules/history.ts`는 아직 KBO 표를 직접 씁니다. 이 두 파일은 KBO 프로필 자체의 구현입니다. `tests/`도 KBO 표를 직접 import합니다(정상).

2026-11-07 추가: 거리 중심 재편과 4도시 승인을 받아 8단계 기초 자료·일정·40인/현역 명단 경계를 구현 중이다. 타입 검사와 빠른 438개 통과, KBO/SIM_VERSION/보호271파일 유지. 아직 MLB 창단·연간 완주 또는 8단계 완료가 아니며 실제 진행 연결을 계속한다. [LEAGUE-PROFILE-STEP8.md](LEAGUE-PROFILE-STEP8.md) 참조.

2026-11-07 추가: 8단계 계약·기본20R 실제달력·창단 표시 단위를 연결했다. 타입/번역 critical·major0, 빠른489통과/성능전용1건너뜀, 보호271파일·KBO/SIM_VERSION 유지. 실제 회계·확장·전체 완주는 미완료이며 초기 성능 측정으로 이어간다. [LEAGUE-PROFILE-STEP8.md](LEAGUE-PROFILE-STEP8.md) 참조.

2026-11-07 성능 초과 체크포인트: 8단계 가입비 별도출자·경기 누락 방지·승인 종료일까지 일정 배치를 연결하고 이사회 정본을 복사했다. 타입/번역 통과·빠른508통과/성능전용1건너뜀·KBO/SIM_VERSION/보호271파일 불변. 미국형 정규2,592/AAA2,400 완주 후 첫 유효 성능비교는 KBO 대비6.764배로4배를 초과했다. 조기 중단 해석을 정정하고 CONTINUE2.4/ROADMAP8에 따라 저장 형식·규칙·난수와4배 기준을 유지하며 병목 계측·최적화를 계속한다. 기본 계약·드래프트와 이후 MLB/NPB 이사회는 아직 미완료다. [LEAGUE-PROFILE-STEP8.md](LEAGUE-PROFILE-STEP8.md)와 [정본](LEAGUE-BOARD-PLAN.md) 참조.

2026-11-07 최신 성능 결정: 사용자가 시즌 전체4배를 폐기하고 경기당KBO의1.3배 이하/MLB하루1군+AAA150ms 이하/3회중앙값으로 변경했다. node --cpu-prof 두 리그 비교·상위15함수와 엔진 안팎 비용을 먼저 기록하고, 저장 형식·규칙·KBO 난수/golden을 보존하며 최적화한다. 앞의4배 중단/유지 기록은 당시 이력이다. 계측·후속 검증은 STEP8에 누적한다.

2026-11-07 추가: 8단계 성능 단위를 마쳤다. Node CPU 상위15함수/엔진 안팎을 계측하고, 일회성 소유권·전략/NFS 재사용 및 등번호 반복 계산을 줄였다. 3회중앙값 경기당1.148415배/최악일138.3589ms로 최신1.3배/150ms 기준 통과, 전체 상태·정식저장·경기결과 불변. 타입·번역critical0/major0·빠른528통과/성능1건너뜀·보호271/KBO/NPB/SIM_VERSION 보존. 증거와 범위는 [STEP8](LEAGUE-PROFILE-STEP8.md); 기본 계약·드래프트 및 이사회는 이어서 진행한다.

2026-11-07 추가: 8단계 기본 드래프트 보상/일반1R 박탈 순서 조립과 최종 계약금 풀 계산을 독립 모듈로 검증했다. 타입/번역critical0·major0·빠른559통과/성능1건너뜀·보호271/KBO/SIM_VERSION 불변. 실제 현금·기한·다음 해 소비 연결 전이며8단계는 계속 진행 중이다. [STEP8](LEAGUE-PROFILE-STEP8.md) 참조.

2026-11-07 추가: 8단계 계약별 적용 기간/보장 평균 연봉과MLBv2 저장 경계를 연결했다. 옵션 보완 포함 타입·번역critical0/major0·빠른579통과/성능1건너뜀·보호271/KBO/NPB/SIM_VERSION 유지. v1원본5종 보존 및 미상약정 추정이행 거절. 실제 과거재정·현금·지명 원장 연결은 계속한다. [STEP8](LEAGUE-PROFILE-STEP8.md) 참조.

2026-11-07 추가: 8단계 현금·지명 원장 기초6파일과 집중64/빠른613검사·타입·번역critical0/major0 통과. 실제 runtime/저장 연결 전이며KBO/NPB/SIM_VERSION 유지. F1 지급 주기는 결과에 크게 영향을 주어 C-month/C-season 질문 대기, 독립 연결 작업은 계속한다. [STEP8](LEAGUE-PROFILE-STEP8.md), [현금 지급일 비교표](MLB-CASH-DATES-PROPOSAL.md) 참조.

2026-11-07 추가: 8단계 최초 약정/옵션 CBT 평가의 독립 계산3파일을 추가했다. 집중36/필수 빠른636통과·타입/번역critical0/major0·보호271 불변. 실제 세금 소비자/양도/중도 단년 연결은 후속이며 F1 주기 선택을 기다린다. [STEP8](LEAGUE-PROFILE-STEP8.md) 참조.

2026-11-08 추가: 미국형 트레이드의 실제 양쪽 현금·월별 흐름·40인 교환과 룰 5 등록 의무 이전을 연결했다. 타입·집중21·빠른768/성능1건너뜀·번역critical0/major0, KBO/NPB golden과 보호 경로 불변. 실제 방출·CBT·룰 5 반환·성능은 계속 진행한다. [STEP8](LEAGUE-PROFILE-STEP8.md) 참조.

- 2026-11-08: 8단계 완료 — MLB 연간 진행·이사회 B0~B6, 전체 2,386 통과/기존 실패 2, 경기당 1.26090배·하루 137.220ms 중앙값. KBO golden·SIM_VERSION 유지. 9단계 진행.

- 2026-11-08: 9단계 완료 — 공용 시나리오 6종의 세 리그 첫 시즌·포스트시즌, 전체 2,413 통과/기존 실패 2. KBO 시나리오 결과·golden·SIM_VERSION 불변. STEP9 후 10단계 밸런스를 계속한다.

- 2026-11-09: 10단계 완료 — 세 리그 각각 3시드×10시즌 완주, NPB·MLB 지정 경기 지표 통과, 전체 2,420 통과/기존 실패 2. KBO·SIM_VERSION 불변, NPB·MLB v4 마이그레이션 등록. STEP10 후 최종 저장·EXE·성능 검증으로 계속한다.

## 6. 남은 단계와 완료 조건

### 2단계: 남은 KBO 고정 부분을 프로필로 옮기기 (KBO 결과는 그대로)

| 대상 | 위치 | 할 일 |
|---|---|---|
| 연도별 규정 | `src/rules/history.ts`의 `rulesFor`, `rulesOfYear` (20개 파일이 `rulesFor` 사용) | `LeagueProfile`에 `rulesOfYear(year, history)`를 추가하고, `rulesFor`가 프로필을 통해 부르게 합니다. 순환 import에 주의하세요(history.ts → profile.ts → profiles/kbo.ts → history.ts). KBO 프로필에서는 함수를 늦게 참조(`(y, h) => rulesOfYear(y, h)`)하면 안전합니다 |
| 돈 계산 함수 | `src/rules/kbo2026.ts`의 `salaryCapFor`, `minimumSalaryFor`, `foreignNewCapUsd` 등 | 프로필의 함수 또는 프로필 값을 읽도록 바꿉니다. 이 파일은 profile.ts를 import하면 안 됩니다(프로필 쪽에 두세요) |
| 통화 표시 | `src/ui/format.ts`의 `money`, `moneyShort`; `src/ui/FaMarket.tsx`의 `eok`, `manwon` | 프로필에 `currency`(단위, 표시 형식)를 둡니다. 내부 저장 단위는 KBO 만 원을 그대로 둡니다 |
| 기존 구단 | `src/league/clubs.ts`(`STADIUMS`, `existingTeams()`, Draft Room 구단 사용) | 프로필에 `clubs()`를 둡니다. KBO는 지금 함수를 그대로 연결합니다 |
| KBO 구단 id 직접 사용 | `allstar.ts`, `fans.ts`, `layout.ts`, `lineage.ts`, `scenarios.ts`, `twelve.ts`, `weather.ts` | 리그 공용 로직이면 프로필로 옮기고, 시나리오 전용이면 그대로 둡니다. 어느 쪽인지 목록으로 남기세요 |
| 선수 이름 | `src/draftroom/names.js`(수정 금지), `src/league/eranames.ts`, `src/i18n/names/` | 프로필에 이름 풀 선택(`ko`/`ja`/`en-us`)을 두고, 리그 계층에서 감쌉니다 |
| 2군 | `futures`를 참조하는 42개 `src/league` 파일 | 프로필의 `farm` 단계 목록으로 일반화합니다. 지금은 1단계만 지원하면 됩니다 |
| 아마추어·국가대표·교포 | `amateur.ts`, `kyopo.ts`, `abroad.ts`, `asiaseries.ts` 등 | 프로필이 켜고 끌 수 있게 플래그를 둡니다 |
| 경기 엔진 튜닝 | `src/league/tuning.ts`(`ENGINE`, KBO 평균에 맞춤) | 프로필에 보정 계수 자리를 만듭니다. KBO는 1.0 |

**완료 조건**: KBO의 golden 해시가 같고, 전체 테스트가 기준선과 같으며, 파일 맨 위에서 규정을 미리 꺼내 두는 곳이 없어야 합니다.

### 3단계: NPB 프로필

- `src/rules/profiles/npb.ts` 파일과 `docs/RULES.md`에 NPB 장을 만듭니다. 값마다 근거(출처)를 적고, 현실에 없는 값은 "게임용 가정"이라고 밝힙니다.
- 1차 값:
  - 12개 구단, 센트럴·퍼시픽
  - 143경기, 무승부 있음(12회 제한)
  - 지명타자: 퍼시픽은 사용, 센트럴은 2027년부터 도입 예정(근거 확인)
  - 지배하 선수 70명 + 육성선수
  - 1군 등록 인원은 **연도별로 바뀌니 근거를 확인**하세요
  - 외국인: 1군에 4명, 투수나 타자 한쪽만 4명은 불가
  - 드래프트: 10월, 1라운드 경합 추첨, 이후 웨이버 순
  - FA: 국내 FA 7~8년 / 해외 FA 9년, 연봉 순위 A·B·C 보상
  - 포스트시즌: 리그별 상위 3팀의 클라이맥스 시리즈(1위에게 1승 어드밴티지) → 일본시리즈 7판
  - 포스팅: MLB로
- 이미 있는 발판:
  - `postseason.ts`의 `bracket.style === 'npb'`와 `NPB_ROUND_NAME`
  - `TWELVE_CLUB_SCHEDULE` 양대 리그
  - 육성선수, 1·2군 등록·말소
- 구단은 가상 이름이 기본값입니다. 이름 편집 체계는 `src/presentation/fictional-catalog.json`을 따릅니다.
- `profiles/kbo.ts`에서 쓰는 `Widen<typeof KBO_2026>`는, 이때 직접 작성한 인터페이스로 바꿉니다. NPB에 없는 항목(아시아 쿼터, 2차 드래프트 등)은 선택 항목으로 합니다.
- 창단 화면에 리그 선택을 넣습니다. 세이브마다 리그 하나로 고정합니다.
- **완료 조건**: NPB 리그로 창단 → 첫 시즌 → 오프시즌 → 두 번째 시즌까지 완주하는 테스트가 통과하고, 3개 언어 화면이 1280/390 폭에서 넘치지 않으며, KBO golden이 그대로여야 합니다.

### 4단계: 3D 중계

- 구장 형태(`src/league/layout.ts`)를 프로필별로 둡니다.
- 새 중계 문구는 지금 한국어뿐이라 영어·일본어를 추가합니다(`src/match/`).
- `src/match/vendor/`는 카스페나 렌더러입니다. 고칠 때는 `src/match/VENDOR_NOTES.txt`에 기록하세요.

### 5단계: MLB 프로필 (단순화)

- 162경기, 30구단 + 신생 2팀 = 32구단, 2개 리그(지구 구성 포함)
- 26인 / 40인 명단, 9월 28인
- 마이너 2~3단계(**사용자 결정 필요**)
- 룰5 드래프트, 연봉조정 3년, FA 서비스 6년, 확장 드래프트
- 사치세는 **한 단계짜리 단순 사치세**
- 포스트시즌 12팀(와일드카드 3판 → 디비전시리즈 5판 → 챔피언십시리즈 7판 → 월드시리즈 7판), 연장 승부치기
- 재사용할 것:
  - `src/leagues/us/rules.ts`의 값
  - `src/leagues/us/data/`의 연고지, 산하 구단, 드래프트 슬롯, 별명
  - `engine-adapter.ts`의 정규 이닝·승부치기 처리
  - 확장 드래프트 보호 규칙
- 별도 화면인 `USApp`(`src/leagues/us/ui/App.tsx`)은 KBO 화면을 함께 쓰도록 대체합니다. 기존 미국형 세이브를 어떻게 처리할지는 사용자에게 묻습니다.
- **완료 조건**: NPB와 같은 완주 테스트 통과, 렌더러 메모리를 KBO 수준으로 유지.

### 6단계: 시나리오 정리

- `src/league/scenarios.ts`의 15종을 "공용"과 "KBO 전용"으로 나누고, 프로필에 `scenarios` 목록을 둡니다.
  - 공용: 불경기, 불인기, 부상병동, 판타지, 재기 등
  - KBO 전용: 서울의 왕, 통일 리그, 1982 원년 등

### 7단계: 밸런스

- `npm run calibrate`를 프로필별로 돌립니다.
- 목표값(실제 NPB·MLB 리그 평균)은 `docs/CALIBRATION.md`에 근거와 함께 적습니다.
- 결과가 바뀌는 단계이므로 `SIM_VERSION`을 올리고 `npm run golden:write`를 실행합니다.

## 7. 사용자 결정이 필요한 것 (임의로 정하지 마세요)

1. MLB 마이너 단계 수(2단계 / 3단계)
2. MLB 사치세의 깊이(권장: 단순 사치세 한 단계)
3. NPB 신생팀 조건(가입금, 특별지명 등). 현대 전례가 없어 게임용 가정이 필요합니다
4. NPB 신생팀 수(권장: 짝수를 맞추는 2팀)
5. 기존 미국형(`src/leagues/us`) 세이브와 화면의 처리 방식
6. `league-profile` 브랜치를 `main`에 병합할 시점

## 8. 하지 말 것

- `src/draftroom/*.js` 수정
- 2단계까지 `SIM_VERSION`을 올리거나 golden 파일을 다시 쓰는 것
- KBO 세이브에 `league: 'kbo'`를 기록하는 것
- 기존부터 실패하는 테스트 2개를 이번 작업에서 고치는 것(별도 작업으로 처리)
- 미국형 CBT 관련 파일 삭제
- `push`(원격 저장소 없음), `main`으로의 임의 병합

2026-11-08 추가: 8단계 이사회 B1·B2 연결, 필수836/최종집중53통과·타입/번역critical0 major0·실제 브라우저24조건 통과. 보호 경로/KBO golden을 유지하며 CB/PPI·다년 이사회·성능과 후속 단계를 계속 진행한다. STEP8과 LEAGUE-BOARD-B1-B2.md 참조.

2026-11-08 추가: B3 실제 지명과 B4·B5 역사 경계/화면42조건 연결. 필수848/집중46/KBO등18통과, 이사회 꺼짐 두 시즌의 NPB·MLB 전체 저장 해시가 이사회 전과 동일. NPB3시드×5시즌 완료. MLB 다년 검증과 성능·8단계 전체 검사를 계속한다.

2026-11-08 추가: B6 양 리그 각3시드×5시즌 완주·저장 검증 완료. 전체2,379통과/기존실패2에 추가된 캐시 대기 오류는 한도 수정 후 완주 재검사8개 통과. 후속 타입·집중48통과, KBO/NPB golden 보존. 공용 비용 현금 연결과 소속 조회 재사용을 반영했고 성능 최종 합격은 계속 진행한다. LEAGUE-BOARD-B6.md/STEP8 참조.
