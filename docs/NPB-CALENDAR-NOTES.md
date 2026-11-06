# NPB 연간 달력 정책과 날짜 계산

작성: 2026-11-07. 이 단위는 날짜 정책·순수 계산 함수·선택적 저장 시계 타입을 추가한다. 경기·신인 계약·FA 선언·포스팅 이적을 실행하는 연간 루프 통합은 별도다. KBO에 달력 필드를 만들거나 기존 날짜와 난수를 바꾸지 않는다.

## 구현 API

| 함수/타입 | 의미 |
|---|---|
| `LeagueCalendarPolicy` / `NPB_CALENDAR` | 반복 행사, 공휴일, FA 신고일, 신인 교섭 기한, 포스팅 기한 정책 |
| `calendarPolicy()` | 현재 프로필의 선택적 달력. 없으면 `undefined`; 계산 함수의 기본 정책 요청은 누락 시 오류 |
| `profileYearDates(year, policy?)` | `draftOn`, `developmentPublishedOn`, `reserveDueOn`, `reservePublishedOn`, `activeDraftOn` |
| `freeAgencyDates(seriesEndedOn, policy?)` | 신고 개시·마감, 공시, 교섭 개시일. 종료일 다음 날부터 7업무일 계산 |
| `draftRightDeadline(year, pathway, development?, policy?)` | 경로별 마지막 유효 날짜(당일 포함). 국적에서 경로를 추정하지 않음 |
| `postingWindow(openedOn, policy?)` | 첫 교섭일 `openedOn`, 마지막 유효일 `deadline`, 최초 만료일 `expiresOn` |
| `calendarDate`, `addCalendarDays`, `calendarHolidays`, `isCalendarBusinessDay`, `addCalendarBusinessDays` | UTC로 처리하는 게임의 민간력 날짜. 불가능한 날짜·비정수 일수는 거부 |
| `ProfileCalendarState` | 연도, 현재 날짜, 처리 완료 이벤트, 선택적 진행 중 드래프트와 결승 종료·FA 일정 |
| `profileCalendarDate(s)` | 저장 시계 우선. 시계 없는 기존 상태만 시범경기/정규/포스트시즌/기존 겨울 날짜를 대체값으로 사용 |

`openedOn`은 포스팅 신청서 제출 시각이 아니라 **게임에서 협상을 시작할 수 있는 첫날**이다. 날짜 단위 게임이므로 이 날을 1일로 세어 `deadline=openedOn+44일`, `expiresOn=openedOn+45일`이다. 예: 11월 1일 개시→12월 15일까지 유효→12월 16일 만료. 시간대별 마감 시각은 모사하지 않는 게임용 단순화다.

## 근거와 가정

- 신인 지명 10월 22일은 [2026 NPB 공식 개최일](https://npb.jp/news/detail/20260819_01.html)이다. 다른 연도에도 같은 월일을 반복하는 것은 게임용 템플릿이다.
- 보류 제출 11월 30일과 공시 12월 2일은 [선수회 공개 2025 협약](https://jpbpa.net/wp-content/uploads/jpbpa-pdf/agc2425.pdf) 제66·67조를 따른다. 이 정책의 보류 날짜는 지배하 선수 대상이다. 육성선수 보류 명단의 별도 10월 절차와 혼동하지 않는다.
- 육성 공시 `developmentPublishedOn`은 [2026년 10월 30일 공식 발표](https://npb.jp/news/detail/20261030_01.html)의 월일을 반복하는 게임용 템플릿이다. 육성 규약·계약서의 통상 10월 말 절차가 매년 법적으로 10월 30일이라고 뜻하는 것은 아니다. 육성 공시와 이후 선수 제안·선택 처리의 별도 정책은 이 날짜 helper가 결정하지 않는다.
- 현역 지명 12월 9일 반복은 게임용 가정이다. 최신 개최 공지의 공식 원문을 확보하지 못했으므로 연도별 실제 개최일을 재현했다고 주장하지 않는다.
- FA의 7업무일 신고, 다음 날 공시, 그 다음 날 교섭은 [NPB 공식 FA 설명](https://npb.jp/announcement/2019/fa_about.html)을 따른다. 실제 게임 결승 마지막 날짜를 인수로 받는다.
- 공휴일은 [내각부 2026 표](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html)에 맞추어 16개 공휴일, 일요일 대체휴일, 두 국경일 사이 평일을 계산한다. **2026 법정 구조를 모든 가상 연도에 반복**하며 역사적 개정·일회성 이동은 재현하지 않는다. 춘분 3월 20일·추분 9월 23일도 2026 월일로 고정한다. 따라서 2027년 실제 춘분 달력과 다른 것은 명시된 가정이다.
- 일반 지명 교섭 기한은 [2026 NPB 공식 개요](https://draft.npb.jp/draft/2026/information.html)의 다음 해 3월 말, 사회인 1월 말, 해외 학교 7월 말을 명시적으로 분기한다. 해외 학교 여부는 실제 저장된 가상 학업 자료로만 판단한다.
- 육성 기한은 일반 지명의 같은 경로를 반복하는 **게임용 가정(최신 원문 확인 필요)**이다. [선수회 공개 2014 육성 규약](https://jpbpa.net/wp-content/uploads/2021/12/tp2014.pdf) 제4조는 신인 규약 일부를 준용하지만, 일반적인 교섭 만료 월일을 직접 밝히지 않는다. `developmentDeadlineVerified=false`로 이 한계를 정책에 보존한다. 기존 육성 최소급여·계약금 설정은 이 달력 단위에서 바꾸지 않았다.
- 포스팅 최대 교섭 기간은 [MLB 공식 설명](https://www.mlb.com/glossary/transactions/japanese-posting-system)의 45일이다. 신청 허용 월일과 실제 성공 판정은 이 helper가 결정하지 않는다.

## 검증

`tests/npb-calendar.test.ts`는 2026 공휴일 전체, 2024·2025 일요일 대체휴일, 2026 고정 춘분 가정, 결승일별 FA 신고·공시·교섭, 연말·윤년·45일 경계, 경로별 신인 기한, 저장 시계 복구, 기존 상태 대체값, 잘못된 날짜를 검사한다.

- `npx tsc --noEmit`: 통과 (`calendar-tsc.log`).
- `npx vitest run tests/npb-calendar.test.ts tests/league-golden.test.ts`: 2파일·15테스트 통과, 20.38초 (`calendar-quick.log`).
- 로그 위치: `../audits/league-profile-step4-20261106/`.
- 아래 경기 이벤트 단위와 별도로 실제 계약·포스팅 대기, 전체 테스트, 커밋까지 완료했다고 주장하지 않는다.

## 경기 날짜와 10월 지명 연결

`profile-game-calendar.ts`의 `beginProfileGameDay`는 다음 경기 전의 빈 날짜를 하루씩 전진하고, `finishProfileGameDay`는 그날 모든 경기 뒤 웨이버 청구를 마감한다. `closedThrough`를 저장해 사용자 결정 대기와 저장 복구가 같은 날짜의 마감이나 마이너 경기를 반복하지 않게 한다. 교섭권은 마지막 유효일 다음 날 만료한다. 웨이버 선수는 마감일 경기까지 활동하지 않으며, 청구 우선순위에는 마감일 최종 성적을 반영한다.

정규시즌은 빈 날짜에도 해당 날짜의 등록일·마이너 경기를 먼저 계산한다. 시범경기 이전·도중에는 정규시즌 등록일을 주지 않는다. 포스트시즌에도 실제 경기 날짜와 마이너 잔여 일정을 전진시키되 정규 등록일은 추가하지 않는다. 기존 프로필에 달력 정책이 없으면 새 helper는 상태를 바꾸지 않는다. `startSeason`은 미완료 웨이버를 지우지 않고 전년도 날짜를 이어받되, 새 시즌의 완료 이벤트·드래프트·FA 달력 메타데이터를 초기화한다. 교섭권·웨이버 기록 자체는 별도의 영속 상태에 남는다.

`profile-calendar-events.ts`는 10월 22일에 기존 `openDraft/runDraft`를 호출한다. 포스트시즌과 겹치거나 다음 경기까지 쉬는 날이어도 먼저 이 날짜에서 기존 `draftPick` 결정을 받는다. 추첨·지명 상태는 `profileCalendar.draft`에 보존하며 새 경기 엔진이나 별도 지명 경로를 만들지 않는다. 지명 완료 전에는 해당 날짜의 경기를 진행하지 않고, 완료하면 같은 날짜에서 재개한다. 겨울에는 이 드래프트 상태를 재사용한다. 지명은 교섭권만 부여하고 선수 등록·급여는 실제 계약 단계에서 처리한다.

`tests/npb-game-calendar.test.ts`는 실제 웨이버 처리에 대해 마지막 날 성적, 하루 단위 마감, 날짜 건너뛰기, 저장 재개, 교섭권 만료, 정규·포스트시즌 호출부를 검사한다. `tests/npb-calendar-draft.test.ts`는 10월 22일 중단, 저장 전후 동일 지명 결과, 선택 후 재개, 미완료 포스트시즌의 다음 시즌 이동 차단, KBO 무변경 경로를 검사한다. 작은 행정 fixture로 경기 연결 경계를 검증하며, 완전한 선수단의 경기 성적 증거로 해석하지 않는다.

- `npx tsc --noEmit`: 통과 (`calendar-event-tsc.log`).
- `npx vitest run tests/npb-calendar-draft.test.ts tests/npb-game-calendar.test.ts tests/npb-calendar.test.ts tests/npb-draft.test.ts tests/league-golden.test.ts`: 5파일·35테스트 통과, 27.39초 (`calendar-event-quick-final.log`).
- KBO golden 및 `SIM_VERSION`은 수정하지 않았다. 전체 NPB 진행 검증은 별도 `npb-play` 결과로 판단한다.

## 포스팅 신청일 연결

일본형 공통 겨울은 현재 날짜에 구단 승인과 신청 계획을 기록하고, 11월1일 이전 계획은 해당 개시일까지 대기하는 게임용 일정 템플릿이다(`posting.applicationStart`). FA가 10월에 시작되는 짧은 가상 포스트시즌도 있으므로 포스팅 단계 자체가 시계를 11월로 건너뛰지 않는다. 계획과 실제 접수 기록을 구분하며, 일별 진행이 10/22 지명·10/30 육성 공시·11/1 접수를 순서대로 처리한다. 11월1일을 실제 선수별 신고 완료일로 소급하지 않는다. 개별 교섭의45일 기한과 국제계약 가능기간은 별도 시장 정책이 검사한다.
