# NPB·MLB 이사회 인계서 (B0 ~ B6)

작성: 2026-11-07 · 기준 계획: `docs/LEAGUE-BOARD-PLAN.md`(league-profile 브랜치에 복사된 정본, SHA `71ccecc…`). 이 문서는 그 계획을 **코드로 옮길 순서**와 이미 만든 토대를 적습니다. 계획과 다르면 계획이 우선합니다.

작업 위치: league-profile 브랜치(8단계의 "MLB·NPB 이사회 별도 단위"). 기본 드래프트·계약을 끝낸 뒤 시작합니다.

---

## 1. 이미 만든 것 (club-content 브랜치)

| 파일 | 내용 |
|---|---|
| `src/content/board/agenda.ts` | NPB 16개·MLB 22개 안건 표(`NPB_AGENDA`, `MLB_AGENDA`). 값 범위, 시대별 기본값(`history`), 안건이 오를 수 있는 연도(`window`), 노사 협약 안건(`cba`), 한쪽 리그 안건(`side`), 찬성·반대 성향(`for`/`against`, `Trait`), 안건이 오르는 원인(`cause`, `Cause`) |
| 같은 파일의 순수 함수 | `defaultFor(item, year)`, `inWindow`, `isBargainingYear(year, firstYear)`(5년마다, 첫 겨울 포함), `agendaFor(league, year, firstYear)`, `votersFor(item, clubs)`, `needed(league, voters)`(4분의 3 올림), `carries(item, yes, voters, unionAgrees)`, `leanOf(item, traits, up)`, `stepFrom(item, now, up)`, `cbEligible(clubs)`, `cbSplit(eligible, draw)`, `ppiPicks(candidates)` |
| `tests/league-board-agenda.test.ts` | 7개: 표의 일관성(값 오름차순, 기본값이 범위 안, 3개 언어 문구), 실제 역사 기본값(MLB 1957·2002·2026, NPB 1965·2004·2026·2027), 시대·협약 해 거르기, 한쪽 리그 투표와 4분의 3, 성향과 값 이동, CB·PPI, 실명 없음 |
| `src/i18n/content-messages.tsv`의 `content.lboard.*` 86줄 | 안건마다 `.name`·`.desc`(ko/en/ja), 화면 문구 `content.lboard.ui.*`(협약 안건 표시, 한쪽 리그 투표, 통과 기준, 통과·부결·선수협 거부 뉴스, CB A/B·PPI 지명 표시) |

이 토대에는 리그 상태도 난수도 없습니다. 난수가 필요한 CB 나누기는 엔진이 `mlb:cbRounds:<year>` 흐름의 `draw(n)`을 넘깁니다. 한쪽 리그 이름은 문구 안의 `{league}`에 프로필의 가상 리그명을 넣습니다(실명 금지).

## 2. 지킬 것

- KBO 이사회(`src/league/board.ts`)의 안건 표, 투표, 난수 순서, 결과는 그대로입니다. KBO golden `9865d66f…`, NPB v3 golden, KBO 이사회 테스트가 바뀌면 안 됩니다.
- 이사회가 꺼진 NPB·MLB는 지금 기본 규정과 같은 결과여야 합니다(MLB에 CB·PPI 없음).
- 새 난수는 `npb:board:<year>`, `mlb:board:<year>`, `mlb:cbRounds:<year>`에서만 뽑습니다.
- 기존 미국 상세판 `src/leagues/us`는 동결입니다.
- 저장: 통과된 변경은 지금 KBO처럼 `BoardChange`(from, item, value) 기록으로 남깁니다. 프로필 버전을 올려야 하면 지금의 `mlb-2026-v2` 이행 규칙(빈 초기 저장만 이행, 진행 중 저장은 안내)을 따릅니다.

## 3. 단계

### B0: 토대 가져오기

league-profile 브랜치에는 `content-messages.tsv`와 그것을 읽는 동기화 스크립트가 아직 없습니다. 그래서 이렇게 가져옵니다.

1. `git checkout club-content -- src/content/board/agenda.ts tests/league-board-agenda.test.ts`
2. club-content의 `src/i18n/content-messages.tsv`에서 `content.lboard.`로 시작하는 줄 86개를 그대로(CRLF 유지) `src/i18n/port-messages.tsv` 끝에 붙입니다. 키는 둘 다 `port.content.lboard.*`가 됩니다.
3. `node scripts/sync-port-messages.mjs`, `npm run i18n:guard`(critical·major 0), `npx vitest run tests/league-board-agenda.test.ts`(7개 통과).
4. 나중에 club-content를 다시 맞출 때(C0)는 같은 키가 두 파일에 생기므로 `content-messages.tsv` 쪽의 `content.lboard.*` 줄을 지웁니다. 인계서 CLUB-CONTENT-HANDOFF의 C0에도 적어 두었습니다.

### B1: 프로필에 이사회 켜기와 규정 칸

- `npb.ts`·`mlb.ts`의 `board`를 `{ ruleChanges: true, agenda: 'npb' | 'mlb' }`로 넓힙니다. 샌드박스 밖 기본값은 KBO처럼 꺼짐입니다.
- 안건마다 "지금 값"을 읽고 쓰는 곳을 정합니다. 프로필 규정에 이미 있는 값(지명타자, 포스팅 연차, FA 연차, 외국인 등록, 육성선수, 연장, 경기 수, 현역 명단, 포스트시즌, ABS, 드래프트 라운드·추첨 등)은 그 값을 읽고, 통과된 `BoardChange`가 있으면 그 값을 씁니다. 없는 값은 `defaultFor(item, year)`가 기본값입니다(`'profile'`이면 프로필 규정).
- 안건 하나가 실제로 아무것도 바꾸지 않는다면(그 규정을 엔진이 아직 쓰지 않음) 그 안건은 표에서 빼지 말고 `window`를 비워 오르지 않게 한 뒤 보고서에 이유를 적습니다. 효과 없는 투표는 만들지 않습니다.

### B2: 회의 흐름

- KBO처럼 겨울 오프시즌 첫 단계 전에 엽니다. 실행위원회가 `agendaFor(league, year, firstYear)` 가운데 원인(`cause`) 점수가 높은 1~2개를 올리고, 사용자 구단도 1개를 올릴 수 있습니다(KBO와 같음).
- 원인 점수(`Cause`)는 엔진이 리그 상태로 계산합니다. 예: `pitcherBatInjury` = 지난 시즌 투수 타석 부상 수, `smallMarketDrought` = 시장 하위 구단의 최근 3년 포스트시즌 진출 수, `prospectsHeld` = 상위 유망주를 개막 마이너에 둔 구단 수. 각 원인의 계산식과 문턱은 그 단계 STEP 문서에 적습니다.
- 구단 표: `leanOf(item, traits, up)` + 원인 당김 + 작은 무작위(`<league>:board:<year>`). 구단 성향(`Trait`)은 엔진이 구단 사실(시장, 연봉, 순위, 유망주 수, 프레이밍 등)로 정합니다. 사용자 구단 표는 단장이 고릅니다.
- 투표 구단은 `votersFor`(한쪽 리그 안건은 그 리그만). 통과는 `carries`. `cba` 안건은 구단주 통과 뒤 선수협 판단을 거치고, 거부하면 KBO의 항의·파업 흐름을 그대로 씁니다.
- 통과는 다음 시즌부터. 뉴스는 `content.lboard.ui.passed`·`failed`·`unionRefused`.

### B3: 효과 — CB와 PPI

- `cbRounds`가 1이면 드래프트 계획 때 `cbEligible`로 대상 구단을 고르고 `cbSplit`으로 A·B를 나눕니다. A는 1라운드 뒤, B는 2라운드 뒤. `mlb-draft-entitlements.ts`의 권리 목록에 끼우고 순번별 기준액과 구단별 계약금 한도에 포함합니다. 지명권 거래를 지원하지 않으면 거래 불가로 두고 보고서에 적습니다.
- `ppi`가 1이면 시즌 종료 시상(`awards.ts`) 뒤 `ppiPicks`로 구단을 정하고 다음 드래프트 1라운드 뒤에 붙입니다. 후보의 "구단 유망주 순위"는 시즌 전 게임의 유망주 목록에서 고정해 저장합니다.
- 다른 안건은 프로필 규정 값을 바꾸는 것뿐입니다. 경기 규칙이 바뀌는 안건(지명타자, 승부치기, 투구 시간, 시프트, ABS)은 엔진이 이미 그 규정을 읽는지 확인합니다.

### B4: 역사 모드

- 시작 연도가 과거면 각 안건의 기본값은 `defaultFor(item, startYear)`입니다. 예: MLB 1957 시작은 보류 조항 1, 고액 신인 의무 등록 1, 154경기, 포스트시즌 2구단, 드래프트 없음.
- 이후 겨울마다 `agendaFor`가 시대 안의 안건만 올립니다. 실제 도입 연도 근처에서 원인 점수가 높아지도록 "실제 연도와의 거리"를 원인 점수에 더할 수 있습니다. 결과는 투표로 정해지므로 실제와 달라도 됩니다.
- 시나리오 "V9의 시대"(NPB 1965)와 "브루클린이여 안녕"(MLB 1957)이 이 경로를 씁니다(`docs/LEAGUE-SCENARIOS-HANDOFF.md` S4·S5).

### B5: 화면

- 지금 KBO 이사회 화면을 그대로 쓰고, 안건 카드에 세 가지를 더합니다: 노사 협약 안건 표시(`content.lboard.ui.bargaining` + `bargainingNote`), 한쪽 리그 투표 표시(`sideOnly`), 통과 기준(`needed`).
- 드래프트 화면의 순번 표에 `cbA`·`cbB`·`ppi` 꼬리표를 붙입니다.
- 1280·390 폭에서 넘침 없음. 폰트는 게임 기본(`--game-text-font`).

### B6: 검증과 보고

`docs/LEAGUE-BOARD-PLAN.md` 8장의 완료 조건 그대로입니다. 요약:

- NPB·MLB 각각 이사회를 켜고 5시즌 × 시드 3개. 안건이 오르고 투표되며, 한쪽 리그 안건은 그 리그만 투표, MLB 협약 해 1회와 선수협 동의·거부, 통과한 CB·PPI가 드래프트 순번에 반영됨.
- NPB 1965·MLB 1957 시작에서 시대 밖 안건이 오르지 않음.
- 이사회를 끈 NPB·MLB는 지금과 같은 결과(전체 상태·저장 해시 비교).
- `npm run i18n:guard` critical·major 0, 실명 없음, KBO golden·NPB golden 불변.
- STEP 문서에 안건별 통과율과 연간 지명 인원 변화(CB·PPI 포함)를 적습니다.

## 4. 멈출 때

- 안건의 효과가 저장 구조를 크게 바꿔야 할 때(새 영구 필드가 여러 개 필요).
- 원인 점수나 성향을 아무리 조정해도 5시즌 동안 통과율이 0%이거나 거의 100%일 때(설계 문제이므로 수치와 함께 보고).
- KBO 결과나 난수가 바뀔 때.
