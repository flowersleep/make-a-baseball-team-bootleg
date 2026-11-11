# NPB 이사회 규정 변경 감사와 차단

작성: 2026-11-07 · 6단계 UI 검증 중 발견 · 기준: 5단계 `3ab290e` 이후 작업본

## 적용 근거와 경계

`LEAGUE-PROFILE-ROADMAP.md` 2장 3번은 프로필에 없는 선택 기능을 끄도록 지시한다. NPB 프로필은 고정 규정·명시적 리그 배치·정해진 드래프트 방식을 제공하며, 한국형 이사회가 이를 개정하는 범위나 투표 정책은 정의하지 않는다. 따라서 한국형 이사회를 새 일본형 규칙으로 추정하지 않고 NPB에서 비활성화한다.

이 수정은 이사회 경로만 다룬다. ABS 기본값 문제는 별도 심판 정책 단위에서 처리한다. KBO의 규정·문구·투표 난수와 저장 구조는 유지한다. NPB 프로필 버전·마이그레이션·golden 갱신은 단계 통합 작업에서 처리한다.

## 수정 전 실제 재현

브라우저 UI로 창단부터 첫 신생팀 경기를 진행한 저장본:
`../audits/league-profile-step6-20261107/npb-browser-resume/first-team-day-1-kbo-expansion-npb-stage6-browser-2027.json.gz`

이 저장본에는 `board.on=true`와 2026년 CPU 구단 12표 찬성으로 통과한 `lottery=1`(2027년 적용)이 이미 들어 있었다. 같은 회의에서 `faSeasons=9`, `foreign=4`도 제안됐으나 부결됐다. 사용자가 1군에 참가하기 전에는 이사회 결정 화면 없이 자동 회의가 진행된다.

저장본을 메모리에서 복제해 SSR로 읽은 결과:

| 변경 | 표시/규정 반환 | 실제 효과 |
|---|---|---|
| `firstTeam=30` | 등록 30·벤치 29 | 기존 NPB 31·26 대신 실제 등록 검사에도 적용 |
| `rosterLimit=65` | 65 | 지배하 정원·계약 여유·명단 정리에 적용 |
| `faSeasons=9` | 일반 9, 대학 8 | NPB 자격 기준보다 먼저 반환되어 실제 자격 변경 |
| `games=128` | 128 | NPB 일정은 여전히 143경기 |
| `draftRounds=13` | 13 | NPB 지명은 프로필의 10라운드 유지 |
| `extras=11` | 11 | NPB 경기 규정은 12회 유지 |
| `twoLeagues=0` | 단일 리그 | `leagueSides`와 `twelve.leagues` 삭제 후 14구단 일정 조회에서 `NPB expansion clubs need explicit league assignments` 예외 |

원본 저장 파일은 변경하지 않았다. 이 재현은 과거 저장본의 문제를 확인한 것이며 수정 후 저장본 재생 결과를 주장하지 않는다.

## 경로별 추적

| 경로 | 수정 전 문제 |
|---|---|
| `league/era.ts`의 `setEra`, `boardValue` | 모든 리그의 저장 변경을 읽는다. `board.on=false`여도 과거 변경은 계속 적용된다 |
| `rules/history.ts`의 `rulesFor`, `withBoard` | NPB 고정 규정 위에 한국형 등록·정원·FA·경기 수 등의 개정을 덮어쓴다 |
| `league/board.ts`의 `items`, `boardMeets`, `committeeMotions`, `ownMotions` | 일부 부재 기능만 제외하며 NPB 전체의 규정 변경 가능 여부는 검사하지 않는다 |
| `league/offseason.ts`의 이사회 처리 | 사용자 구단이 1군에 합류하기 전에도 CPU 회의를 진행한다 |
| `league/board.ts`의 `holdMeeting`, `strike` | 개정 결과와 뉴스를 저장한다. 일정 개정이 무시되더라도 파업의 관심도 감소는 실제로 발생할 수 있다 |
| `league/board.ts`의 `boardLeagues` → `season.ts`의 `startSeason` | 확정한 리그 배치를 지운 뒤 다음 시즌 일정을 만든다 |
| `league/board.ts`의 `setBoardOn`, `checkRule`, `setRule` | 설정 화면이나 직접 액션에서 비지원 개정을 켜거나 기록할 수 있다 |

실제 경기 결과를 바꾸는 다른 항목은 `threeBatter`(투수 교체 제한), `abs`(프레이밍·항의 처리), `nationalManager`(국가대표 결과 계수)다. 반대로 외국인 보유/등록 수, 외국인 금액·교체 수, 최저연봉, 포스팅 연수, 승부치기, 현역 드래프트 등은 NPB의 별도 정책 또는 분기에서 덮어써 표시와 실제 진행이 어긋날 수 있었다. `lottery`는 정상 10월 달력 드래프트에서는 적용되지 않지만 기존 겨울 대체 경로에는 적용 지점이 남아 있었다.

## 구현

- `rules/board.ts`: 선택 정책 `LeagueBoardPolicy.ruleChanges`.
- `rules/profile.ts`: `boardRulesAvailable(from?)`. KBO는 명시적으로 켜고, NPB는 끈다. 정책이 없으면 끈다.
- `league/era.ts`: 프로필 모듈이 설치하는 지연 조회 함수를 통해 비지원 저장 변경을 적용하지 않는다. era에서 profile을 런타임 import하지 않아 기존 순환 의존을 늘리지 않는다. 프로필 초기화 전 독립적인 기존 era 사용은 그대로 둔다.
- `league/board.ts`: 자동 제안 전에 반환해 난수를 소비하지 않는다. 회의, 수동 변경, 이사회 활성화, 리그 배치 변경을 차단한다.
- `league/expansion.ts`: 직접 창단 요청에 옛 `board:true`가 들어와도 NPB 이사회 상태를 새로 만들지 않는다.
- 기존 `votes`, `log`, `changes`, `on` 필드는 삭제하거나 다시 쓰지 않는다. 이미 열린 구버전 이사회 결정은 변경 없이 완료 처리해 진행을 막지 않는다.
- 생성/설정 화면은 같은 capability로 이사회와 수동 규정 편집을 숨기고 고정 규정 안내를 표시한다(별도 UI 담당 단위).

과거 경기 결과를 다시 계산하거나 이미 소실된 리그 배치를 이 helper에서 복구하지는 않는다. 기존 저장본 복구가 필요하면 `profileAssignments` 등 저장된 확정 자료를 근거로 마이그레이션에서 다룬다.

## 검증

`tests/npb-board.test.ts`는 다음을 검사한다.

1. 저장된 개정 무시와 이력 보존, `withEra` 왕복 및 `setEraBoard` 직접 호출.
2. 자동 회의·선수협 제안·뉴스·부수 효과를 막고 이사회 난수를 호출하지 않음.
3. 수동 규정 변경과 활성화 요청 차단.
4. 이미 열린 구버전 이사회 결정의 정상 완료.
5. 단일리그 개정 이력이 있어도 확정 배치 유지 및 14구단별 143경기 일정 생성.
6. 정책이 없는 프로필 비활성화, 기존 KBO 수동 변경·계절 적용·회의 활성화 유지.
7. 직접 NPB 창단 요청의 옛 `board:true` 무시.

검증 결과: `npx tsc --noEmit` 통과, 관련 빠른 검사 13파일·54테스트 통과(KBO golden/projection 포함), scoped `git diff --check` 통과. KBO 해시는 `9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30`, `SIM_VERSION`은 `2.0.77` 그대로다.

검증 로그는 `../audits/league-profile-step6-20261107/npb-board-tsc.log`와 `npb-board-quick.log`에 남긴다. 단계 전체 검사·NPB 새 golden은 통합 담당자가 수행한다.
