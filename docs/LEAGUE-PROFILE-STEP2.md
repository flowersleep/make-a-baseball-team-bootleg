# 리그 프로필 2단계 작업 기록

대상: `league-profile`, 시작 커밋 `4912734`.
범위: `LEAGUE-PROFILE-HANDOFF.md` 6장 2단계. NPB/MLB 프로필과 새 시나리오는 추가하지 않았다.

## 연결한 경계

| 영역 | 프로필 / 어댑터 | KBO에서 보존한 것 |
|---|---|---|
| 연도 규정 | `LeagueProfile.rulesOfYear`, `rules/history.ts`의 `rulesFor` | 연도 이동, 역사 모드, 이사회 덮어쓰기 순서. 원래 `rulesOfYear`는 KBO 구현으로 유지 |
| 금액 계산 | `LeagueProfile.money`, `rules/profile.ts`의 기존 이름 래퍼 | `kbo2026.ts` 원본 계산과 이사회 배율. 공용 리그·UI의 직접 KBO helper import 제거 |
| 통화 | `rules/currency.ts`, `profiles/kbo-currency.ts` | 만 원 저장 단위, 반올림, KRW/USD/JPY 표시 선택, FA 입력값 변환, 기존 3개 언어 번역 키 |
| 구단 | `clubs()`, `clubData`, `profiles/kbo-clubs.ts` | Draft Room 구단 순서, ID, 이름, 색, 창단 시점, 구장, 모기업. 호출마다 새 Team 객체 생성 |
| 이름 | `rules/names.ts`, `league/names.ts`, `profiles/kbo-names.ts` | `ko` 풀, 기존 Draft Room 난수 호출, 역사 이름 생성. KBO 드래프트의 기존 선수 객체는 그대로 반환 |
| 2군 | `farm.levels`, `league/farm.ts` | 한 개 경기 단계, 명단·시즌·경력의 기존 저장 키, 일정 ID와 seed, 경기 수·성장·부상 계수, 상무 |
| 기능 | `features`, `featureYears` | KBO에서는 모든 기존 기능 활성화. 아마추어 경력, 국가대표, 해외 교포/귀환 베테랑, 해외 진출, 아시아 시리즈의 진입 경로 분리 |
| 엔진 | `engine`, `league/engine/calibration.ts` | BB/HBP/K/HR/BABIP 기본 확률에 모두 1.0. RNG 호출 및 기존 logit 산식 순서 유지 |
| 화면의 지연 조회 | `Manual.tsx`, 구·신 `NewGame.tsx` | 도움말 규정과 중복 구단명 목록을 화면에서 사용 시 계산. 기존 문구·폰트·아이콘 유지 |

프로필 타입은 통화·구단·이름·육성·기능·엔진별 작은 모듈로 분리했다. 원본 KBO 데이터 구현은 `src/rules/profiles/kbo-*.ts`에 두었다. `era.ts`에는 실행 시 import를 추가하지 않았다.

### 구단 ID 분류

| 원래 위치 | 분류와 처리 |
|---|---|
| `allstar.ts` | 공용 올스타 편성: 기존 드림 측 구단 ID 목록을 `clubData.allStarFirstSide`로 이동. 저장되는 `dream`/`nanum` 식별자는 유지 |
| `fans.ts` | 공용 관중 계산: 구단 인기, 연도별 붐, 기존 구단 명명권 후원을 `clubData.attendance`로 이동 |
| `layout.ts` | 공용 구장 선택·효과: `clubData.layouts()`와 `neutralLayout()` 사용. 평균 기준은 선택된 구장 표별로 캐시. 합산 순서와 반올림 유지 |
| `twelve.ts` | 공용 라이벌 대진: `clubData.naturalRivals`로 이동. 사용자와 12번째 구단의 연결 순서는 유지 |
| `weather.ts` | 공용 기후 선택: 구단/도시별 기후 구역, 구역 계수와 기본 구역을 `clubData.weather`로 이동. 기상 RNG와 월별 발생식은 유지 |
| `lineage.ts` | 두 용도가 있어 분리. KBO 계보·과거 구장 표는 `kbo-lineage.ts`, 공용 이동 거리·별명·기록 화면의 조회는 `clubData.lineage()` / `historicParks()` 사용. KBO 1982 전용 시나리오는 원래 표의 호환 export 유지 |
| `scenarios.ts` | `SEOUL_RIVALS`는 서울 시나리오의 지정 대상이므로 유지. 15개 시나리오의 공용/KBO 분류와 프로필별 노출은 인계서 6단계의 별도 작업 |

`LAYOUTS`, `NEUTRAL`, `FICTIONAL_LABELS`, `NATURAL_RIVALS`, `LINEAGE`, `PARKS`, `FEATURE_FROM`, `SANGMU` 같은 원래 KBO 데이터 export는 기존 테스트·KBO 전용 코드의 호환성을 위해 남겼다. 리그 공용 실행 경로는 프로필을 읽는다. 구장 편집기의 기존 해외 구장 프리셋은 편집용 카탈로그이며 새 MLB 리그 설정이 아니다.

### 이름과 번역

- 이름 풀 식별자는 `ko | ja | en-us`이며 현재 등록된 프로필은 `ko`를 쓰는 KBO 하나다. 다른 리그의 이름을 임의로 생성하거나 KBO로 대체하지 않는다.
- `draftroom/names.js`와 `draftroom/clubs.js`를 포함해 Draft Room 파일은 수정하지 않았다.
- `eranames.ts`는 KBO 역사 이름 구현으로 보존하고, 리그 선수·직원·교포·해외 귀환 베테랑은 이름 어댑터를 통해 호출한다.
- `i18n/names/*.json`은 표시 언어의 음역 표다. 시뮬레이션 이름 생성 풀과 분리한 채 유지하며, UI 언어를 바꿔도 선수 이름과 RNG는 바뀌지 않는다.

### `futures` 참조 점검

시작 커밋에서 `git grep -l -w futures HEAD -- src/league`로 확인한 파일은 41개다. 인계서의 42개를 목표 개수로 맞추지 않고 실제 참조를 분류했다.

| 파일 | 처리 |
|---|---|
| `briefing`, `development`, `discipline`, `entry`, `expansion`, `fa`, `fantasy`, `farmreport`, `futures`, `history`, `legacy1982`, `market`, `military`, `national`, `offseason`, `payroll`, `postentry`, `rival`, `season`, `state`, `trade`, `views` | 명단·시즌·요약 접근을 타입별로 확인해 `farmLevel()` 키로 연결. 원래 22개 파일의 56개 속성 접근을 분류하여 수정 |
| `injuries`, `movenews`, `scouting`, `tempforeign` | 경기/경력 단계 판정, 부상 배율, 영입 배치 대상은 프로필 단계 사용 |
| `moves`, `views` | 상무 여부와 표시를 프로필의 별도 팀 설정으로 조회 |
| `tuning` | 원본 `FUTURES`와 `INJURY.futures` 수치는 그대로 두고 KBO 프로필에서 제공. 성장 서술의 `byRoute.futures`는 경기 단계가 아닌 기존 성장 경로 식별자 |
| `actions`, `bird`, `clubmove`, `devforeign`, `facilities`, `finance`, `life`, `lineage`, `manager`, `postseason`, `staff`, `unified`, `voluntary` | 주석, KBO 전용 시나리오, 1군 참가 전 상태 설명 또는 이미 공용인 판단. `manager`의 지역 변수 `futures`는 별도 명단으로 경기를 치르는지 나타내는 불리언이므로 유지 |

저장 인터페이스와 화면 DTO의 `futures` 이름은 바꾸지 않았다. `ClubRoster.futures`, `LeagueState.futures`, `SeasonSummary.futures`, `SeasonRecord.level`, 부상 표시와 통계 화면의 불리언이 여기에 해당한다. 새 필드를 저장하지 않고 기존 속성 순서도 유지한다.

`farm.levels`가 정확히 한 단계가 아니면 명시적으로 오류를 낸다. 2~3단계 구현이나 저장 구조 확장은 수행하지 않았으며, 인계서 7장의 사용자 결정이 먼저 필요하다.

## 검증 기록

작업 단위마다 `npx tsc --noEmit`과 인계서의 빠른 4개 테스트를 실행했다. 이후 단위부터 Draft Room 일치 테스트도 함께 실행했다.

| 검사 | 결과 |
|---|---|
| 시작 기준선 | 타입 검사 통과, 빠른 4파일/10테스트 통과 |
| 연도·금액·통화 분리 | 타입 검사 통과, 빠른 4파일/10테스트 통과 |
| 구단·구장·이름 분리 | 타입 검사 통과, 빠른 검사 + Draft Room + 구장 검사 6파일/26테스트 통과 |
| 육성·기능·엔진 및 마지막 경계 수정 | 각 타입 검사 통과, 빠른 검사 + Draft Room 5파일/20테스트 통과 |
| `npm run i18n:guard` | 통과. critical 0 / major 0 / minor 1084 / info 1923. 번역 파일과 화면 문구는 변경하지 않음 |
| 모듈 로드 시 프로필 조회 검사 | 364개 소스, 3550개 함수의 직접 호출·래퍼 호출을 추적: 0건 |
| 파일 보존 | golden·버전·Draft Room·미국형 271파일 SHA-256 동일. 수정하지 않은 줄의 줄바꿈과 기존 파일의 CRLF/LF 형식 동일 |
| 전체 `npx vitest run` | 기준선 일치: 1513 통과 / 기존 실패 2 / 건너뜀 2. 265파일 중 263 통과 / 기존 실패 2. 새 실패 0. 591.43초 |

기존 4개 프로필 테스트에 동적 조회, 지원하지 않는 리그 거부, 기능 비활성 경로, 엔진 계수, 저장 키, 구장 기준 교체 검사를 확장했다. 테스트 개수 자체는 늘리지 않아 기준선 1513개와 직접 비교할 수 있다.

고정 값:

- `SIM_VERSION`: `2.0.77`
- golden의 시뮬레이션 해시: `9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30`
- `tests/fixtures/league-golden.json` 파일 SHA-256: `9e8ea509e39523ac7d1e95a642f38e4f562bdb092201a07a59dd2c5778981697`
- `src/core/version.ts` 파일 SHA-256: `a2c49e3d8ed56120116a08fef5cd414989c74991d080d24738852eaf4c22cce6`

전체 테스트에서 재현된 기존 실패 두 개 (이 두 실패 때문에 명령 종료 코드는 1):

1. `tests/desktop-save-integrity.test.ts` — `leaves disk I/O errors distinguishable from damaged-save errors`
2. `tests/native-catalog.test.ts` — `lists current native slots without reading their full payload and resolves club names in every display language`

로그와 해시 대조 결과는 worktree 밖 `../audits/league-profile-step2-20261106/`에 보관했다. `main` 병합, push, CBT 수정, SIM_VERSION 변경, golden 재생성은 하지 않는다.
