# 리그별 시나리오 확장 인계서 (S0 ~ S6)

작성: 2026-11-07 · 브랜치 `club-content` (작업 폴더 `C:\Users\ywoo0\Documents\Codex\2026-10-25\new-chat\work\port-project-content`)
목업: https://claude.ai/artifact/4Ym78pbieXJaSuv1tbXxEn (사용자 확인용)

이 문서를 끝까지 읽고 시작하세요. 사용자가 확정한 방향을 그대로 옮긴 것입니다.

---

## 1. 목표와 확정된 방향

| 항목 | 확정 내용 |
|---|---|
| 리그별 시나리오 | KBO에만 시나리오가 많습니다. NPB와 MLB에도 **그 리그의 특색, 역사, 제도를 살린 시나리오**를 둡니다(KBO의 "돌아온 탕아", "백 투 더 패스트" 같은 느낌) |
| 기존 구단 맡기 | 시나리오 선택지에 **기존 구단의 단장으로 시작하는 방식**을 추가합니다. 창단 없이 리그에 있는 구단을 맡습니다 |
| 명칭 (Steam 출시) | **실제 구단명, 모기업명, 리그명, 결승 시리즈 명칭을 쓰지 않습니다.** 구단은 게임의 가상 명칭을 쓰고, 유저가 설정에서 직접 이름을 바꿀 수 있습니다 |
| 언어 | 새 문구는 모두 한국어·영어·일본어(스페인어는 `docs/SPANISH-LOCALE-PLAN.md` C9 이후) |

### 명칭 규칙 (가장 중요)

- 게임에는 이미 가상 명칭 체계가 있습니다: `src/presentation/fictional-catalog.json`(구단·모기업·구장·리그·대회의 가상 기본 이름과 실명 별칭), `src/presentation/fictional-labels.ts`(Steam 빌드 표시 변환, 설정 화면의 "표시 명칭" 덮어쓰기 `baseball.display.fictional-names.v1`). 새 시나리오는 이 체계 위에 올립니다.
- 시나리오 데이터는 구단을 **게임 id**(`{ club: 'lotte' }`)나 **조건**(`'smallestMarket'`)으로만 가리킵니다. 문구는 `{club}` 자리표시자를 쓰고, 화면에서 `fictionalLabel(club:<id>:name)`(유저가 바꾼 이름 포함)로 채웁니다.
- 시나리오가 새로 만드는 구단(센다이 신생 구단, 몬트리올 구단, MLB 확장 후보 도시 구단)은 `content.scenario.club.*`에 가상 기본 이름이 있습니다. 이 구단들을 가상 명칭 목록에 넣어 설정 화면에서 바꿀 수 있게 합니다(S1).
- 실제 도시와 실제 역사(2004년 합병과 파업, 홋카이도 이전, 1965~73 연속 우승, 몬트리올 구단 이전, 1957년 서부 이전 등)는 시나리오의 주제로 씁니다. 그 안의 구단은 모두 게임의 가상 구단입니다.
- **실제 사건은 유추할 수 있게 씁니다(사용자 결정).** 사건·시대·통칭은 이름 그대로 써도 됩니다: "머니볼", "염소의 저주"(1945년 시카고), "브루클린이여 안녕"(1957년), "V9의 시대"(1965~73). 쓰지 않는 것은 구단·모기업·리그·대회의 상표(실제 구단명, KBO·NPB·MLB, 한국시리즈·일본시리즈·월드시리즈, 센트럴·퍼시픽 리그)입니다.
- **KBO 구단 가상 명칭은 NPB·MLB와 같은 방식입니다(사용자 결정):** 실제 연고 도시 + 원래 이름을 떠올릴 수 있는 별명. 서울 레전즈, 창원 랩터스, 대전 팰컨스, 부산 타이탄스, 인천 오션즈, 수원 소서러스, 서울 코디악스, 서울 제미니스, 대구 레오스, 광주 벵골스(약칭은 별명, 4자 이내). `fictional-catalog.json`과 `kbo-clubs.ts`의 `KBO_FICTIONAL_LABELS`(언어 리소스)가 같은 이름을 씁니다.
- **KBO의 기존 시나리오 15종은 그대로 둡니다(사용자 결정).** 제목, 이야기, 조건을 바꾸지 않습니다.
- 화면 문구에는 리그명(KBO·NPB·MLB, 메이저리그 등)과 결승 시리즈 명칭(한국시리즈·일본시리즈·월드시리즈), 실제 리그 이름(센트럴·퍼시픽)을 쓰지 않습니다. "최종 시리즈", "한 리그", "북미 프로리그"(가상 리그명) 같은 일반 표현을 씁니다.
- `tests/league-scenarios.test.ts`가 문구와 소스에 실명이 없는지 가상 명칭 목록의 별칭으로 검사합니다. 새 문구도 이 검사를 통과해야 합니다.
- **참고(이번 범위 밖, 사용자에게 보고만):** 기존 KBO 시나리오와 게임 문구에는 실명이 소스와 리소스에 남아 있고, Steam 빌드는 화면에서만 가상 명칭으로 바꿉니다. 배포 파일 안에 실명 문자열이 남는 것이 문제가 되는지는 사용자가 정합니다. S6 보고서에 배포 번들 안 실명 문자열 수를 적어 주세요(`../steam-audit.mjs`가 있으면 그것으로).

## 2. 이미 만든 것 (기틀)

새 파일이고 게임 어디에서도 아직 import하지 않으므로 결과·세이브는 바뀌지 않습니다.

| 파일 | 내용 |
|---|---|
| `src/content/scenarios/catalog.ts` | 시나리오 18종: 공용 맡기 4(`takeoverFree`, `takeoverRebuild`, `takeoverDynasty`, `takeoverSmallMarket`), KBO 2(`kboBusan`, `kboSponsor`), NPB 6(`npbRealignment`, `npbHokkaido`, `npbIkusei`, `npbPosting`, `npbKansai`, `npbShowa`), MLB 6(`mlbExpansion`, `mlbMontreal`, `mlbMoneyball`, `mlbProcess`, `mlbCurse`, `mlbWestward`). 각각 리그, 시작 연도, 시작 방식(`found` / `takeover`와 구단 고르는 규칙 `Pick`), 금·은·동 조건(`Goal`), 보정(`Mods`), 예정 사건(`ScriptedEvent`), 필요한 엔진 기능(`Need`), 문서용 역사 주제(`theme`). `scenarioText(id, part, club)`로 표시 문구 |
| `src/content/scenarios/rules.ts` | 순수 함수: `pickClubs`(규칙별 후보 구단, 결정적), `takeoverPackage`(부임 시 자금·연봉 예산·지원·신뢰·유예·시설 추정), `facilitiesFor`(AI 구단 시설을 시장 순위로 추정), `goalMet`, `medalOf`, `decided`(메달 판정과 종료) |
| `src/i18n/content-messages.tsv` | 시나리오 문구 90개(18종 × 제목·한 줄·이야기 2·목표), 시작 방식·구단 고르기 문구, 새 구단 가상 이름 6개. ko·en·ja |
| `tests/league-scenarios.test.ts` | 7개: 리그별 전용 시나리오 수, 3개 언어 문구, **실명 없음**, 메달 단계, 구단 고르기 규칙, 부임 패키지, 메달 판정 |

## 3. 지킬 규칙

리그 프로필 인계서(3장)와 클럽 콘텐츠 인계서(`docs/CLUB-CONTENT-HANDOFF.md` 3장·3.5장)의 규칙을 그대로 따릅니다. 이 작업에서 특히 중요한 것:

1. **기존 시나리오 불변.** `src/league/scenarios.ts`의 15종과 그 결과(KBO golden `9865d66f…`)는 바뀌지 않습니다. 새 시나리오는 옆에 더하고, 리그 프로필 9단계의 `profile.scenarios` 목록에 리그별로 넣습니다.
2. **기존 구단 맡기는 창단을 돌리지 않습니다.** 확장 드래프트, 퓨처스 1년, 12구단 생성을 하지 않습니다(설정이 12구단을 켜면 그때는 기존 규칙대로). 구단의 장부·계약·구장·모기업·팬은 그대로 이어받고, 단장이 가져가는 것은 `clubmove.ts`의 규칙과 같습니다.
3. **금액은 배수로.** 보정은 게임이 이미 주는 값(창단 예산, 구단 연봉, 구단주 지원, 리그 평균 연봉)의 배수입니다. 통화별 금액을 새로 적지 않습니다.
4. **결정성.** 새 난수는 새 흐름(`league-scenarios:<id>:<year>` 등)에서만. 구단 고르기와 메달 판정은 난수를 쓰지 않습니다.
5. **과거 연도 시작.** KBO의 `past`처럼 `era.ts`의 연도 이동으로 만든 리그에서 시작합니다. NPB·MLB에 실제 과거 명단 데이터를 만들지 않습니다. 그 시대의 제도(지명타자 없음, 육성 명단 없음, 돔 없음 등)는 프로필의 연도별 기능 플래그(`FEATURE_FROM`과 같은 방식)로 둡니다. 제도 근거는 `docs/RULES.md`에 "게임용 가정" 또는 출처와 함께 적습니다.
6. **명칭.** 1장의 명칭 규칙. 화면 문구에 실명·리그명·결승 시리즈 명칭 금지.

## 4. 단계

### S0: 기준 맞추기
- 리그 프로필이 9단계(공용·KBO 전용 시나리오 분류)까지 끝나고 `main`에 병합된 뒤, 클럽 콘텐츠 인계서 C0과 함께 이 브랜치를 `main` 위로 옮깁니다.
- 프로필의 `scenarios` 목록에 `scenariosFor(league)`의 id를 더합니다. 시나리오 선택 화면은 기존 시나리오와 새 시나리오를 함께 보여주고, "시작 방식"(새 구단 창단 / 기존 구단 맡기) 필터를 둡니다.

### S1: 기존 구단 맡기 (공통 기반)
| 할 일 | 위치 |
|---|---|
| 새 게임 설정에 `start?: 'found' \| 'takeover'`와 `takeoverClub?: TeamId` (없으면 지금처럼 창단) | `state.ts` `ExpansionSettings`, 새 게임 화면 |
| `takeOver(s, teamId, def)`: 사용자 구단을 그 구단으로. `clubmove.ts`의 `moveToClub`에서 창단 부분을 뺀 경로(장부·계약·구장·모기업·팬 상속, 구단주 신뢰·목표는 `takeoverPackage`) | 새 `src/league/takeover.ts` |
| 구단 고르기: `pickClubs`에 넘길 `ClubSnapshot`을 지난 시즌 순위·시장·연봉·마지막 우승에서 만듦. 후보만 고를 수 있는 화면 | `standings.ts`, `history.ts`, 새 게임 화면 |
| 시설: 사용자 구단이 된 순간 시설 목록이 필요하므로 `facilitiesFor`로 채움(클럽 콘텐츠 C1의 캠퍼스 이전과 같은 경로) | `facilities.ts`, `campus/legacy.ts` |
| 시나리오가 만드는 새 구단의 가상 이름을 가상 명칭 목록에 등록해 설정 화면에서 바꿀 수 있게 함 | `fictional-catalog.json` 또는 설정 화면의 목록 |
| 맡은 구단을 떠나는 경우(12구단 이동, 이직 제안)는 기존 `clubmove.ts` 규칙 그대로 | — |

**완료 조건:** 세 리그에서 "기존 구단 단장"으로 시작해 한 시즌을 끝까지 진행하는 테스트. 창단 없이 시작한 세이브가 저장·불러오기 됨. 창단으로 시작하는 기존 흐름의 KBO golden 불변.

### S2: 메달 판정
- `rules.ts`의 `medalOf`, `decided`를 겨울 판정(지금 `scenarios.ts`가 하는 곳)에 연결합니다. 결과 화면은 기존 금·은·동 화면을 씁니다.
- `SeasonRecord`는 순위표, 포스트시즌 결과, 관중, 육성 출신 주전 수(육성 명단에서 시작한 선수 중 출전 기준을 넘긴 수), 자체 구장 여부에서 채웁니다.
- `scoreFrom: 'afterPosting'`(npbPosting)은 두 선수가 모두 떠난 다음 시즌부터 셉니다.

### S3: 공용·KBO 시나리오
- 맡기 4종과 KBO 2종. KBO 2종의 구단은 id(`lotte`, `kiwoom`)로만 가리키고 화면은 가상 명칭입니다.
- 보정 연결: `payrollCap`(연봉 예산 고정), `fanPressure`(팬 기대가 관중·신뢰에 주는 영향 배수, `fans.ts`·`parent.ts`), `grace`(평가 유예 시즌), `trustLoss`, `money.support: 0`(구단주 지원 없음, 포스팅 이적료는 구단 수입).

### S4: NPB 시나리오
| 시나리오 | 새로 필요한 것 |
|---|---|
| `npbRealignment` (2004) | 시작 전 AI 구단 둘의 합병(한 구단이 사라지고 선수는 합병 구단으로), 사용자 신생 구단의 분배 드래프트(합병 구단 보호 25명 밖에서). 리그는 12구단 유지(사용자 구단 포함). 프로필의 센다이 구단이 이 시나리오에서는 사용자 신생 구단 자리 |
| `npbHokkaido` | 첫 겨울 연고 이전 결정(`relocation.ts`를 다른 도시로 쓰는 경로), 이전 후 관중 기준, 자체 구장 건설(클럽 콘텐츠 캠퍼스·구장 프로젝트) |
| `npbIkusei` | FA 영입 금지 시즌, 외국인 상한 2, 육성 명단 상한 × 1.5, 2군 시설 시작 단계 |
| `npbPosting` | 시작 시 두 스타의 포스팅 요청 사건(허락/거절), 이적료 수입, 거절 시 신뢰·사기 하락 |
| `npbKansai` | 팬 압박 배수(관중은 높게 유지) |
| `npbShowa` (1965, "V9의 시대") | 과거 연도 시작, 그 시대 제도(지명타자 없음, 육성 명단 없음, 돔 없음), AI 라이벌 왕조(도쿄 구단 하나가 강하게 시작, 연속 우승 수를 기록해 `rivalStreak`로 넘김) |

### S5: MLB 시나리오
| 시나리오 | 새로 필요한 것 |
|---|---|
| `mlbExpansion` | 32 → 34구단 확장(사용자 + AI 1), 확장 드래프트, 리그·지구 재편(17·17). 후보 도시 5곳 중 선택 |
| `mlbMontreal` | 몬트리올 창단(가상 이름 기본값), 확장 드래프트. 리그는 33구단(홀수면 AI 1구단을 더해 34로, 프로필 일정 규칙에 맞춰 결정하고 STEP 보고서에 적음) |
| `mlbMoneyball` (2002, "머니볼") | 과거 연도 시작, 연봉 예산 리그 평균 40% 고정 |
| `mlbProcess` | 평가 유예 3시즌, 이후 신뢰 하락 × 1.3 |
| `mlbCurse` ("염소의 저주") | 시카고의 구단(`{ city: 'chicago' }`, 두 구단이면 사용자가 고름), 1945년 이후 최종 시리즈에 오르지 못한 가상 역사, 팬 압박 × 1.5 |
| `mlbWestward` (1957, "브루클린이여 안녕") | 과거 연도 시작, 뉴욕의 구단을 맡아 첫 겨울 서부 이전, 임시 구장 3시즌(수용 인원과 구장 계수가 다른 임시 구장), 새 구장 건설 |

### S6: 마무리
- 3개 언어 문구, `npm run i18n:guard`(critical·major 0), `tests/league-scenarios.test.ts`의 실명 검사 통과.
- 시나리오마다 10시즌 자동 진행(시드 3개): 진행 정지 0, 메달 분포(금이 너무 쉽거나 아무도 못 받는 시나리오가 없는지) 보고.
- 기존 시나리오 15종의 결과 불변, KBO golden 불변.
- 보고서: `docs/LEAGUE-SCENARIOS-FINAL.md`(단계마다 `docs/LEAGUE-SCENARIOS-STEP<n>.md`). 배포 번들 안 실명 문자열 수(1장 참고).

## 5. 진행 방식과 멈출 때

- 단계마다 커밋, 단계 끝 전체 테스트(기존 실패 2개 `native-catalog`, `desktop-save-integrity` 외 새 실패 0), 보고서를 쓰고 다음 단계로 넘어갑니다.
- 멈추고 물어볼 때:
  - 기존 구단 맡기가 세이브 구조(`UserClub`)를 크게 바꿔야 할 때
  - 실제 구단명·리그명이 없으면 표현할 수 없는 문구가 생길 때
  - KBO golden이나 기존 시나리오 결과가 바뀔 때
  - `src/draftroom/*.js`나 동결된 `src/leagues/us`를 고쳐야만 할 때
- `main` 병합과 push는 하지 않습니다.

## 6. Codex에 붙여 넣을 지시문

```
작업 폴더: C:\Users\ywoo0\Documents\Codex\2026-10-25\new-chat\work\port-project-content (브랜치 club-content)
docs/LEAGUE-SCENARIOS-HANDOFF.md를 끝까지 읽고 규칙을 지키며 진행해 주세요.
리그 프로필 작업(9단계 시나리오 분류 포함)이 main에 병합된 뒤 S0부터 S6까지 순서대로 진행합니다. 병합 전이면 시작하지 말고 그렇게 보고만 하세요.
- 실제 구단명·모기업명·리그명·결승 시리즈 명칭을 화면 문구와 소스에 쓰지 마세요. 구단은 id와 {club} 자리표시자, 가상 명칭 목록(유저가 설정에서 바꿀 수 있음)으로만 다룹니다.
- 새 문구는 src/i18n/content-messages.tsv에 ko/en/ja로 넣고 npm run i18n:guard와 tests/league-scenarios.test.ts를 통과시키세요.
- 단계마다 커밋, 단계 끝 전체 테스트, docs/LEAGUE-SCENARIOS-STEP<n>.md 보고서를 쓰고 바로 다음 단계로 넘어가세요. 5장의 경우에만 멈추세요.
- 기존 시나리오와 KBO golden(9865d66f…)은 바뀌면 안 됩니다. main 병합과 push는 하지 마세요.
```
