# 6단계 화면 연결 준비

작성: 2026-11-07. `LEAGUE-PROFILE-CONTINUE.md` 1장 R2/R6·4장 6단계와 `LEAGUE-PROFILE-ROADMAP.md` 6단계에 따른 **읽기 전용 조사**이다. 이 문서는 UI 적용·브라우저 검증 완료 보고서가 아니다. 5단계 전체 검사 중 런타임·테스트 소스는 수정하지 않았다.

## 1. 경계와 분담

- KBO 기존 화면 문구는 ko/en/ja 각각 그대로 유지한다. 수정 전 기준 캡처는 root가 별도 보관했다. `SIM_VERSION`, KBO golden, `src/draftroom/**`, `src/leagues/us/**`는 수정하지 않는다.
- KBO·NPB·향후 MLB는 공용 `App`을 쓴다. 기존 미국 상세 모드만 기존 `USApp`으로 보낸다. MLB 공용 프로필은 8단계 전 숨긴다. `availableLeagues()`의 빌드 플래그를 우회하지 않는다.
- catalog 담당: 리그 선택/라우터/App 생성, 구·next 창단 폼, 저장 슬롯의 리그 표시와 경로 확인.
- flow 담당: Decision/Market의 NPB 행정 입력. rules 담당: 가격·용어·도움말. root 담당: 지구/와일드카드 순위·대진표 및 브라우저/Electron 검증.
- 새 표시 문구는 ko/en/ja 모두 리소스로 만든다. 저장되는 canonical 명칭·숫자를 번역하지 않는다. 기존 Pretendard/Pretendard JP 글꼴 경로와 Tossface `Icon`을 재사용한다.

## 2. catalog 담당: 현재 API와 수정 지점

| 기능 | 현재 위치·API | 수정할 연결 |
|---|---|---|
| 시작점 | `src/main.tsx` → `GameRouter` | 새 앱 루프를 만들지 않는다. 기존 locale·표시 설정의 다시 그리기 경로를 유지한다. |
| 라우터 | `src/ui/GameRouter.tsx`: `{mode:'korean';fresh:boolean}` 또는 `{mode:'american';save:SaveFile\|null}` | 공용 경로의 선택 리그를 `LeagueId`로 표현한다. legacy US 경로의 `initial`, `onInitialConsumed`, `onKorean` 계약은 그대로 둔다. 동시에 하나의 App만 native close/자동 저장을 소유해야 한다. |
| 선택 카드 | `src/ui/LeagueSelect.tsx`: `onSelect(mode:'korean'\|'american')`, `busy?` | KBO/NPB 공용 리그와 기존 미국 상세를 구분하는 선택값을 사용한다. KBO 기존 제목·본문은 그대로, NPB는 가상 리그명+일본형. 현재 명칭 편집용 `FICTIONAL_CATALOG`/`fictionalLabel` 재사용. `data-league-select` 기존 값은 KBO/legacy US에서 보존한다. |
| App 진입 | `src/ui/App.tsx`: `App({onAmerican?,startFresh?})`, `leagueChoice:'korean'\|null` | 새 게임 선택 리그를 전달받아 보관한다. 불러온 게임의 `league`가 선택값보다 우선한다. 실행 중 리그를 바꾸는 설정은 만들지 않는다. |
| 생성 | 같은 파일 `build(seed,era=0)`, `found(settings,seed)`, `spectate(seed)` | 캐시 키에 리그를 포함하고 `createInWorker(seed,onProgress,era,league)`에 넘긴다. 같은 seed/era의 KBO promise를 NPB에 재사용하지 않는다. `setEra(league)`의 league=null 시 KBO 복귀와 창단 화면의 선택 프로필을 구분한다. |
| worker | `src/ui/leagueClient.ts`, `src/worker/league.worker.ts` | 이미 optional `league?:LeagueId`를 지원한다. 기존 KBO 요청은 league 필드를 생략한다. 별도 worker 프로토콜·시뮬레이션을 만들 필요가 없다. worker 실패 시 `createLeague` fallback도 같은 league를 받는다. |
| 공통 창단 상태 | `src/ui/NewGame.tsx`: `useFoundingForm(initialSeed)` | 선택 리그를 받아 `candidateCities()`/프로필 도시를 사용한다. 현재 `ulsan` 기본값, `CITIES`/`REAL_CLUB_CITIES`, `setEra(number)`의 KBO 강제를 KBO 경로에만 남긴다. NPB는 프로필 도시 첫 유효값으로 초기화하고 프로필 설정 후 `cityById`를 호출한다. |
| 구 창단 화면 | `NewGame({seed,busy,onFound,onSpectate})` | 공유 form의 후보·시나리오·리그/팜 배정·예산을 렌더한다. KBO 기존 배치와 문구를 보존한다. |
| 새 창단 화면 | `src/ui/next/NewGame.tsx`: `NextNewGame({f,initialSeed,busy,onFound,onSpectate})` | form이 제공하는 목록을 사용한다. 지금은 `SCENARIOS`를 다시 직접 필터하고 `goals[0]!.id`를 읽으므로 공용 목표가 없을 때도 안전해야 한다. `money3`의 지원금은 현재 KBO `PARENT.support[t]` 고정: NPB는 `founding.budgets[t].support`를 표시한다. |
| 추천값·중복 | `recommended(...)`, `takenClubNames()` | KBO 추천 이름을 NPB에 복사하지 않는다. 프로필 도시·가상 구단 목록 기반으로 유효한 추천을 구성하고 기존 프로필 구단의 short/name 중복을 검사한다. 사용자 입력은 locale 변경으로 바꾸지 않는다. |
| 창단 배정 | `ExpansionSettings.profileAssignment?:{league,farmGroup,division?}` | NPB `founding.leagues`는 central/pacific, `expansionFarmGroups`는 east/central이다. 두 선택을 폼에 명시해 저장한다. `profile-founding.ts`는 누락을 오류로 처리하므로 UI에서 기본값을 몰래 core에 추론시키지 않는다. |
| 동시 신생팀 | `founding.simultaneousCompanion`, 기존 `TwelveSettingField` | NPB는 동시 신생팀이 반대 리그/팜 그룹으로 배정됨을 표시하고 KBO 12구단 추가 옵션을 노출하지 않는다. 기존 KBO 옵션은 그대로 둔다. |
| 새 게임 전 경고 | `src/ui/NewGameDialog.tsx`: `onSaveAndStart,onStart,onClose,native?` | 저장·취소·기존 게임 보관 흐름과 포커스 트랩을 보존한다. 리그 선택 UI를 이 경고에 중복 구현하지 않는다. 기존 literal 문구의 리소스화는 문구 값 자체를 유지한다. |
| 슬롯 | `src/ui/SaveSlots.tsx`: `store,mode,defaultName?,canSave,saveBeforeNewGame?,onSave,onLoad,onClose` | 현재 `row.league ? profileOf(row.league).terms.league : mode`로 리그 배지를 표시한다. 선택 화면의 리그로 덮어쓰지 않는다. 지원 불가/손상 슬롯은 로드하지 않고 기존 오류 상태로 표시한다. 오류 상세·버튼의 남은 literal 문구는 기존 ko 값을 유지하며 3개 언어로 옮긴다. |
| 저장 요약 | `src/save/summary.ts`: `SaveCatalogMetadata`, `saveIdentity`, `catalogIdentity`; `src/save/slots.ts`: `NamedSaveSummary` | 이미 non-KBO `league`/`rulesVersion`을 전달한다. `mode:'korean'`은 지금 공용 앱 구분이므로 NPB 때문에 저장 형식을 다시 정의하지 않는다. KBO 세이브에 새 league 필드를 넣지 않는다. phase 라벨 번역은 저장 값 변경 없이 표시 경계에서 한다. |

### 창단 폼의 데이터 경계

- `src/rules/profile.ts`에는 현재 scenarios 필드가 없다. 6단계에서는 별도 UI 목록 어댑터로 공용 시나리오 노출을 제한하고, 9단계의 본문·목표·금액·지리 재구성을 앞당겨 완료했다고 표시하지 않는다. KBO는 기존 목록 그대로이다. 공용으로 분류된 시나리오라도 현재 fixed city/화폐/군복무 전제가 남아 있으면 확인 없이 노출하지 않는다.
- `NPB_CITY_LABELS`와 `NPB_CITIES`는 `src/rules/profiles/npb-cities.ts`에 있다. 화면 도시명은 locale별 label, `settings.cityId`와 저장 명칭은 기존 canonical 값을 쓴다.
- `NPB_CURRENCY`는 저장 1만 엔, 입력 1억 엔이다. `ui/format.ts`의 money/moneyShort/parseEok 및 currency adapter를 재사용한다. 표시 설정의 환산 화폐를 저장 원단위로 오인하지 않는다.
- App의 새 seed 접두사나 기본 teamId가 KBO용인 점도 같이 확인한다. 진행 중인 저장의 시드·teamId를 바꾸지는 않는다.

## 3. 다른 담당에게 전달한 막힘

### Decision / Market

- `src/ui/Decision.tsx`의 `DraftTable`과 draftPick 본문은 `league.offseason!.draft!`를 읽는다. 10월 22일 정규/포스트시즌 중 지명에는 `currentProfileDraft(league)`가 필요하다. 초기 draftPrefer도 같은 accessor를 사용한다.
- `secondSubmit`/`developmentRights`는 TITLES만 있고 input useMemo·본문 switch·추천 입력 연결이 없다. 엔진 자동 진행 테스트가 통과했어도 사용자가 직접 선택하는 UI는 별도 검증해야 한다.
- draftPick의 `nomination.attempt`, `development`, `canPass`와 저장된 교섭권을 표시해야 한다. 지명=즉시 입단으로 쓰지 않는다. secondPick 하단은 현재 `mustPick`와 무관하게 null 포기를 노출하므로 의무 라운드에서 숨겨야 한다.

### Standings / Bracket (R2)

- `src/ui/Standings.tsx`의 `Standings({league,onTeam,onBox?,onAct?})`는 `sidesOf`/`leagueTables` 결과를 dream/magic 두 그룹·상위 3팀으로 표시한다. 프로필 대진의 league/division과 별도 와일드카드 순위를 표시하는 순수 view 어댑터가 필요하다.
- `ScheduleLeague`는 현재 `{id,divisions:string[][]}`로 지구 표시 이름이 없다. 순수 표시 metadata/번호 라벨로 연결할 수 있으며 경기 규칙을 바꿀 이유는 없다.
- `src/ui/Bracket.tsx`의 `PostseasonBracket({league,onBox?,onTeam?})`는 공용 `BracketView`를 사용한다. `src/league/postseason.ts` 안의 표시 전용 `bracketView`/`oursIn`에는 3팀×2리그 seedLabel, waiting 카드, `seeds.slice(0,6)`가 남아 있다. `b.profileLeagueIds`와 6팀×2리그를 해석해야 한다. 결과 생성/진출 계산은 수정 대상이 아니다.
- `tests/league-profile-postseason.test.ts`의 32팀 시험 프로필을 재사용해 지구 우승 4+WC2, 상위 2팀 부전승 및 12개 seed를 검사한다. NPB의 1승 어드밴티지·무승부에 의한 상위 시드 진출은 실제 경기 승수와 구분해 표시한다. MLB 선택 카드를 열어 이 검사를 하지는 않는다.

### Manual / Help

- `src/ui/Manual.tsx`의 `Manual()`/`NextManual()`은 공통 glossary/YEAR/FAQ와 `tutorial.decisionTips()`를 쓴다. optional salaryCap guard는 있으나 foreign/포스팅/2차 드래프트/확장 설명과 eok()가 KBO 전제이다.
- `src/ui/Help.tsx`는 title/children 래퍼이며 규정을 만들지 않는다. 정책별 설명 공급자 및 호출부를 수정한다. `tutorial.ts`의 정적 DECISION_TIPS는 KBO 설명을 그대로 반환하는 경로를 보존하고 NPB 새 결정을 보충한다.

## 4. 검증 진입점

### catalog 단위

1. 선택/생성: default 빌드의 KBO+기존 미국 상세 경로, NPB opt-in 빌드, MLB 카드 비노출. 같은 seed/era의 KBO→NPB 선택 전환 시 worker 생성 리그와 캐시가 섞이지 않음. 선택한 프로필로 관전하기도 동일하게 생성.
2. 창단: 구/next 양쪽에서 도시 변경, 중앙/태평양 및 east/central 선택, 이름 중복, 예산·통화, 지원금, 바로 참가/준비 후 참가, 한국 전용 시나리오 비노출. 화면에 없는 옵션이 settings에 남지 않음.
3. 슬롯: KBO/NPB/legacy US를 함께 열거하여 리그 배지·로드 경로·새 게임 전 저장을 검사. 저장 이후 언어를 바꿔도 league/canonical 명칭은 유지. 지원 불가 rulesVersion은 오류로 남기며 현재 게임을 교체하지 않음.
4. 기존 `tests/league-profile-save.test.ts`, `tests/npb-profile.test.ts`와 KBO golden/projection/rules를 빠른 검사에 포함. NPB catalog fixture는 소수 선수의 codec 검사용이므로 이를 실제 완주/GUI 입증에 쓰지 않음.

### 브라우저와 패키지

| 진입점 | 현재 방식 | 6단계 확인 사항 |
|---|---|---|
| `tests/browser/smoke.mjs` | 빌드된 `dist/index.html`을 file URL로 Chromium 실행. `CHROMIUM_BIN`. 기본 legacy 설정과 한국어 locator 다수 | 기존 KBO smoke 유지. NPB 생성→직접 결정 입력→첫 경기→이름 있는 저장→불러오기 추가. next/legacy 창단 모두 검사. data 속성 또는 locale별 명시 label로 선택한다. |
| `tests/browser/locales.mjs` | 인자로 save fixture, `LOCALES`, `SHOT_PREFIX`, `TYPED`; 언어는 `kbo.display.locale`; 기본1440/390 | 명시한 실제 플레이 가능 fixture 사용. 자동으로 정렬상 마지막 save를 고르면 NPB 최소 fixture를 잘못 읽을 수 있다. 1280/390×ko/en/ja, 주요 화면·모달·오류·결정의 가로 넘침과 KBO 문구 스냅샷 비교. |
| `src/ui/display.ts` | `kbo-expansion-display`의 ui=`new`/`legacy`, 기본 new | 두 경로가 공통 form을 써도 둘 다 렌더 검증. locale 전환 및 저장/불러오기 후 프로필 표시가 남는지 확인. |
| `tests/desktop/save-slots.mjs` | 실제 Electron `_electron.launch`, `PORT_EXE`, `PORT_ELECTRON_VERSION`, `PORT_EVIDENCE`; `--port-test --port-profile=<격리폴더>` | 기존 IPC/close flush/reopen 증거 재사용. R6은 실제 패키지에서 NPB 창단→UI 저장→프로세스 종료→재실행/불러오기까지 추가. 사용자 실 saves 폴더를 사용하지 않는다. |
| `scripts/package-desktop.py` | `--runtime`, `--out`, `--distribution steam`; build:steam 산출물 필요 | 확인된 기존 Electron runtime으로 별도 output 생성. NPB 확인용 build는 VITE_LEAGUES=npb를 명시. 기본 배포 활성 리그 정책을 조용히 바꾸지 않는다. |

브라우저 증거에는 리그·locale·UI mode·viewport·저장 슬롯·실제 실행 경로를 남긴다. Electron 재실행 증거와 일반 Chromium file URL 확인은 구분한다. 매 작업 단위 tsc/관련 빠른 검사, 번역 sync/guard 후 단계 마지막 전체 검사와 실제 화면 증거를 합친다.
