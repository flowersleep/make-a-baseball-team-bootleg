# NPB 진행 연결 사전 점검

대상: `league-profile`의 3단계 공용 구조 및 4단계 데이터 작업. 적용 지시: `LEAGUE-PROFILE-CONTINUE.md` 우선, 다음으로 ROADMAP/HANDOFF.

이 문서는 **5단계 구현 전 코드 읽기 결과**다. 아래 항목을 구현했거나 NPB 두 시즌 완주를 검증했다는 뜻이 아니다. 이 점검에서는 소스 수정과 무거운 테스트를 실행하지 않았다.

## 결정 상태

- 사용자 확정: 외국인 **등록 6명 / 경기 출전 명단 4명**. 법적 보유 한도, 등록 한도, 경기 명단 한도, CPU 보강 목표를 서로 다른 값으로 다룬다. 같은 변수에 무제한 보유와 생성 목표를 넣으면 안 된다.
- 사용자 확정: FA는 2026 시즌 기존 A/B 인적·금전 보상을 고정하고 이후 개정은 별도 적용.
- 사용자 확정: 산하 14팀만 구현, 동·중·서 5·5·4팀. 독립 팜 구단은 제외.
- 이미 확정된 NPB 12→14구단, 분배 지명, 가입 비용과 보증금은 CONTINUE 3장의 값을 따른다.
- 위 결정은 2026-11-06 사용자 답변으로 갱신했다. 나머지 표는 구현 전 코드 읽기 당시의 연결 지점이다.

## 우선순위별 연결 지점

| 우선순위 | 파일 / 함수 | 확인한 문제 | 공용 구조에서 필요한 연결 |
|---|---|---|---|
| P0 | `expansion.ts:foundClub`, `rival.ts:rivalDecision/foundRival`, `twelve.ts:assignLeagues` | 사용자만 창단하며 AI 창단은 사용자 1군 진입 이후로 미뤄진다. AI 진입은 창단 연도+2로 고정이고 기존 양대 리그 배정은 두 신생팀을 같은 리그에 둔다 | 프로필별 동시 창단·진입 연도·신생팀 리그 배정. 기존 KBO의 지연 창단 경로는 유지 |
| P0 | `expansion.ts:budgetFor/foundClub`, `parent.ts:baseSupport`, `finance.ts` | 예산·지원은 원화 표이며 진흥금은 모기업 표에서 읽는다. 보증금은 금액 0의 메모만 남기고 차감·반환하지 않는다 | 프로필 창단 예산·지원·진흥금, 보증금 실제 지출 및 10년차 일회 반환 원장 |
| P0 | `manager.ts:foreignSlots`, `offseason.ts:refreshForeigners/trimForeigners` | `foreign.hold`가 법적 한도와 CPU 생성 목표를 동시에 맡는다. Infinity를 넣으면 보강 루프가 끝나지 않는다 | 무제한 법적 보유와 유한 CPU 보강 목표 분리. 등록 6명·경기 명단 4명·투타 조합은 별도로 검사 |
| P0 | `offseason.ts:cutToLimits`, `tuning.ts:OFFSEASON.openSpots` | 외국인 영입 전 여유분이 3명으로 고정된다. 70명 한도에서 국내 67명에 외국인 4명 이상을 더하면 초과할 수 있다 | 프로필별 영입 예약 공간 또는 영입 전 합법적인 빈자리 검사. 보호 계약을 무단 방출하지 않음 |
| P0 | `manager.ts:chooseActive`, `entry.ts:canMove`, `season.ts:setActive` | 자동 명단과 수동 콜업에 NPB 외국인 등록·투타 조합 제한이 없다. 자동 강등은 말소일을 기록하지 않는다 | 자동·수동 공통 명단 검사와 말소 기록. 등록 정원과 경기 명단을 구분하고 10일 재등록 제한을 양쪽에 적용 |
| P0 | `offseason.ts:standardSlots/openDraft/runDraft`, `expansion.ts:draftSlots` | `rules().draft.order`를 사용하지 않고 순차 지명한다. 신생팀 우선 지명 뒤 정상 1라운드도 추가한다 | 동시 1라운드 지명·저장 추첨·탈락팀 재지명, 이후 웨이버/역웨이버 교대. NPB 첫 우선 지명과 정상 1라운드 중복 방지 |
| P0 | `expansion.ts:protectedLists/resolveDecision`, `rival.ts:rivalSpecialDraft` | 사용자는 기존 구단별 선택을 한꺼번에 제출하며 CPU는 별도 루프에서 지명한다 | 두 신생팀이 공유하는 분배 지명 상태. 사용자부터 교대, 28인 보호, 라운드별 동일 구단 유출 제한, 팀당 최대 12명, 기존 연봉 승계 |
| P1 | `contracts.ts`, `posting.ts`, `offseason.ts:foreignRenewalAsk`, `fa.ts`, `trade.ts` | USD 금액을 `MANWON_PER_USD=0.14`로 직접 환산한다. 통화 표시만 바꾸면 엔화 급여·이적료 계산이 틀린다 | 프로필의 저장 단위 기준 USD 환산. KBO에서는 기존 0.14와 연산 순서를 보존 |
| P1 | `market.ts:faGrades`, `offseason.ts:faSeasonsFor`, `contracts.ts:renewSalary` | FA 등급은 3년 평균 급여·리그 순위·나이 C등급을 사용한다. 대학만 별도 자격이며 감액은 원본 곡선이다 | 확정할 FA 기준에 맞춘 급여 순위·학업 경로·재취득 보상·법정 감액 하한 정책. 대기 중인 규정은 임의 확정하지 않음 |
| P1 | `season.ts:convertDevelopment`, `entry.ts:canRegister` | CPU는 5월 1일 이후 전환으로 고정하며 마감이 없다. 사용자도 시작일만 검사한다 | 프로필별 육성→지배하 등록 가능 기간을 동일 검사로 연결 |
| P1 | `seconddraft.ts` | 보호 명단 밖 전체에서 역순 지명하며 CPU 모두가 패스할 수 있다 | 현역 드래프트 제출 후보·필수 지명·순서 정책. 기존 선수 이동·급여 기록 함수 재사용 |
| P1 | `futures.ts:makeFuturesLeague` | 모든 산하팀이 단일 순환 대진을 치른다. 독립적인 리그·지구 편성이 없다 | 산하 구조 결정 이후 `farm` 일정·그룹 정책 연결. 기존 1개 경기 단계 저장 ABI는 유지 |
| P1 | `history.ts:virtualSeason` | 추정 서비스타임 이월이 145일로 고정된다 | 프로필의 연간 서비스 기준을 사용하되 KBO는 기존 값·난수·경력 결과 보존 |
| P1 | `finance.ts:gameShares/postseasonTakes` | 일본식 포스트시즌 배분을 리그 프로필이 아닌 `twelveClubs()` 여부로 선택한다 | 프로필의 포스트시즌 재정 정책으로 선택. 신생팀 이전 12구단도 동일한 규정을 사용 |
| P2 | `players.ts:draftClass`, `national.ts`, `asiaseries.ts`, `mlb.ts` | 이름만 바꾸면 한국형 인물 정보·국가대표·해외 대상 가정이 남을 수 있다 | 가상 일본 인물 정보와 국가대표/해외 대상의 프로필 연결. 4단계 이름 어댑터가 바꾼 범위를 다시 확인 |
| P2 | `postseason.ts:bracketView`, `ui/Standings.tsx`, `ui/Bracket.tsx` | 표시용 시드 설명이 기존 두 리그의 3팀 구성을 가정한다 | CONTINUE R2에 따라 6단계에서 리그·지구·와일드카드와 12팀 대진 표시 검증 |

## 재사용 가능한 경계

- `state.firstTeamIds`는 `firstTeamFrom` 기준이며 팀 수 자체를 제한하지 않는다.
- `twelve.sidesOf`는 새 일정 프로필의 두 리그를 기존 표시 인터페이스로 투영한다.
- 공용 포스트시즌 진행과 DH 없는 경기 엔진은 3단계 구조를 사용할 수 있다.
- 육성 계약과 지배하 정원을 구분하는 `isDevelopment`, `registeredIds`가 이미 있다.
- 산하 명단은 `futures` / `third` ABI를 유지하면서 일정·그룹 정책을 추가할 수 있다.
- 확인한 연결 작업에 **`src/draftroom/**` 또는 `src/leagues/us/**` 수정은 필요하지 않다.** 새 정책이 없을 때 기존 KBO 경로로 실행되게 하여 KBO golden을 보존한다.

## 검증 순서

1. 동시 창단과 정원: 기존 12팀 → 신생 2팀, 양대 리그 7·7, 지배하 초과 0, 생성 루프 종료.
2. 금액과 계약: JPY 저장 단위, USD 환산, 창단 지출·보증금 일회 반환, 감액 하한.
3. 입단과 배치: 추첨 재지명·신생팀 지명 수, 분배 지명 12명 상한, 외국인 6/4, 재등록 기간.
4. 시즌 완주: 두 시즌 및 오프시즌, 팀당 143경기, 무승부·클라이맥스·결승 기록, DH 없는 시즌 강제 검사와 투수 타격 측정.
5. 같은 시드 재현과 NPB golden, 기존 KBO golden·호환성·전체 테스트 기준선 확인.

5단계 소스 연결 및 위 실행 검사는 아직 수행하지 않았다.
