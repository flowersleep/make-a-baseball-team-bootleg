# 구단 운영 콘텐츠 확장 인계서 (C0 ~ C9)

작성: 2026-11-07 · 브랜치 `club-content` (작업 폴더 `C:\Users\ywoo0\Documents\Codex\2026-10-25\new-chat\work\port-project-content`)
기준: `league-profile`의 `d2a9b4b`(리그 프로필 6단계 중간 커밋)에서 갈라짐
목업: https://claude.ai/artifact/CkVQpjQLcTTudGyFAMy8XJ (사용자 확인용, 4차)
스페인어 계획: `docs/SPANISH-LOCALE-PLAN.md` (C9) · 리그별 시나리오와 기존 구단 맡기: `docs/LEAGUE-SCENARIOS-HANDOFF.md` (S0~S6, 이 문서와 같은 브랜치)

이 문서를 끝까지 읽고 시작하세요. 사용자가 확정한 방향을 그대로 옮긴 것입니다.

---

## 1. 목표와 확정된 방향

구단이 자리를 잡은 뒤에도 할 일이 남도록 구단 운영 콘텐츠를 늘립니다. 사용자가 정한 범위는 아래와 같습니다.

| 갈래 | 확정 내용 |
|---|---|
| 구단 캠퍼스 | 시설 목록을 **3D 지도**(건물, 지형, 배경까지 자세히)로 바꿉니다. 구장 부지와 2군 부지에 시설을 배치하고, 이웃 효과와 공사 방해가 있습니다. 게임에 부하가 없어야 합니다 |
| 연고 도시 | 게임에 이미 있는 **구단 독립**(모기업 지분을 한 번에 사들임)을 하면 구장 주변 도시 지도가 열리고, 구역을 개발합니다 |
| 데이터·스카우트 | **지금 서번트는 모두 기본 제공합니다.** 장비를 들일수록 스카우트 범위(우리 선수 → 홈경기 상대 → 리그 → 아마추어 → 해외)가 넓어지고, Baseball Savant를 참고한 새 화면(스탯, 이미지, 분포도)이 열립니다 |
| 재정 투자처 | 현실적인 투자처를 다양하게 둡니다(자산, 구독, 보험, 지분, 상업, 지역, 구단 지분) |
| 단장 | **개인 생활은 제외합니다.** 이사회 신뢰, 팬 지지, 업계 인맥 세 가지만 두고 이직 제안이 오는 정도로 축소합니다 |
| 운영 시스템 | 시즌 정책 카드, 이사회 사건 카드, 구단 박물관 도감, 트레이드 마감일, 시즌 명장면, 선수 관계도. **게임 진행에 부하가 없는 선에서** 넣습니다 |
| 3D 중계 | 보이는 개선안을 만들고, 부드럽게 돌아가도록 최적화합니다 |
| 건물 구분 | 3D 지도에서 **이름표 없이도 건물을 구분**할 수 있어야 합니다. 건물마다 고유한 벽 색, 지붕, 특징 디테일, 그림 아이콘이 있습니다 |
| 언어 | 추가한 모든 문구는 **한국어·영어·일본어**로 제공합니다. **스페인어**는 네 번째 언어로 추가합니다(C9) |

제외: 단장의 개인 자산, 일정, 스트레스, 가족, 특기, 단장 계보, 도시의 실시간 교통 시뮬레이션.

**가장 중요한 조건(사용자):** 새 콘텐츠는 기존 시나리오와 게임성에 충돌하면 안 됩니다. 3.5장의 표가 기준입니다.

---

## 2. 이미 만든 것 (기틀)

모두 새 파일입니다. 아직 시뮬레이션과 화면 어디에서도 import하지 않으므로, 시뮬레이션 결과·세이브·번들은 바뀌지 않습니다(트리 셰이킹).

| 파일 | 내용 |
|---|---|
| `src/content/campus/catalog.ts` | 시설 목록(구역, 크기, 높이, 그리는 모양), 이웃 효과 15쌍, 효과 상한(`EFFECT_CAPS`). 게임 시설 11종은 `legacy`로 연결하고 수치를 갖지 않음. 구장 개선 5종은 `attach: 'ballpark'` |
| `src/content/campus/levels.ts` | 게임 시설의 단계 수치를 `facilities.ts`의 `facilitySpec`에서 가져오고, 효과를 `facilities.ts`의 배열과 같게 적은 표(`LEGACY_EFFECTS`) |
| `src/content/campus/legacy.ts` | 세이브의 시설 목록과 공사를 효과 변화 없이 지도로 옮기는 `fromFacilities` |
| `src/content/campus/layout.ts` | 부지, 배치 검사(공사는 한 번에 하나: `busy`, 역사 모드 연도, 독립 구단 조건), 배치, 단계 올리기(`upgrade`), 완공(`openWorks`), 이웃 효과, 공사 방해(새 시설만), 효과 합계와 상한, 유지비 |
| `src/content/iso/iso.ts` | 등각 투영, 네 방향 회전, 선택(`pick`) |
| `src/content/iso/signatures.ts` | 건물 34종의 모양: 벽 색, 지붕(평지붕·박공·유리·아치·톱니·그물·개방), 특징 디테일(박물관 열주와 박공, 미디어센터 위성 안테나와 전광판, 메디컬센터 헬기장과 적십자, 실내연습장 아치 지붕, 타격 랩 그물 터널, 불펜동 마운드와 차양, 데이터센터 LED와 냉각기, 동작 분석실 카메라 링, 호텔 옥상 수영장, 팬 체험관 대형 야구공, 버스 차고의 버스, 아카데미 시계탑 등), 그림 아이콘(34종 모두 다름). 같은 구역 안에서 벽 색·지붕 조합이 겹치지 않음(테스트) |
| `src/content/iso/scene.ts` | 자세한 3D 지도 그리기(Canvas 2D): 하늘·구름·별·산·스카이라인·들판 배경(캐시), 지형(잔디, 도로와 차선·횡단보도, 강, 광장, 주차장과 차, 철길, 매물 팻말), 건물(벽, 창문, 밤의 불빛, 박공·유리·캐노피 지붕, 옥상 설비, 그림자), 구장(필드, 내야, 관중석 2층, 내야석, 외야석, 조명탑, 전광판, 프리미엄석, 리모델링 지붕), 나무, 가로등, 공사 비계와 크레인, 이름표(겹치면 생략). 캠퍼스 건물은 `signatures.ts`대로 그리고 지붕 위에 아이콘 배지를 띄움(이름표는 배지 위). 연습장 3종(수비·유소년·사회인)은 모양이 각각 다름. 낮·저녁·밤. `createSceneCanvas`는 바뀔 때만 그림. 아이콘 그리기 `glyph`는 범례에도 씀 |
| `src/content/iso/worlds.ts` | 캠퍼스(부지 + 주변 도로·강·주차장·주택가, 2군은 밭과 철길)와 도시(3×3 구역, 구역 종류별 건물, 강, 사업 랜드마크)를 장면으로 만듦. 이름표는 `text`(화면에서는 i18n `displayText`)로 표시 언어로 바꿈 |
| `src/content/iso/browser.ts` | 목업용 묶음 진입점(`npx esbuild ... --global-name=ClubMaps`) |
| `src/content/city/districts.ts` | 도시 구역, 개발 사업 10종, 도시 호감도. 구단 독립 시 열림(`cityOpen`), 연고지 투자와 겨울 기회·감쇠 공유(`startProject`), 효과 합계 |
| `src/content/data/equipment.ts` | 장비 9종(4단계), 스카우트 범위, 설치 조건, 장비 효과. **같은 단계의 장비는 함께 열림**(`TIER_NEEDS`: 같은 선행 장비, `TIER_FROM`: 같은 역사 연도). 3단계 광학 추적·마커리스 동작 분석·해외 데이터는 레이더와 초고속 카메라를 모두 가지면 한꺼번에 열림. 분석원(`analystsFor`) = 프런트 3 + 데이터센터 단계(+3, +5) + 분석 코치(60+ +1, 70+ +2): 1~2단계는 프런트만으로, 3단계 전부는 데이터센터 1단계로, 4단계 플랫폼은 데이터센터 2단계로 운영 가능(테스트) |
| `src/content/savant/views.ts` | 서번트 화면 34종. 각각 `base`(지금 제공) / `free`(엔진 데이터로 새로 그림) / `equipment`(측정 데이터, 장비 필요), 읽는 엔진 데이터(`source`)와 새로 기록해야 할 데이터(`needs`) |
| `src/content/finance/investments.ts` | 투자처 24종과 배당 계산. 구단 지분 투자 없음(구단 독립이 그 역할), 전용기는 전세기 대체 |
| `src/content/front/offers.ts` | 평판 세 가지(이사회 신뢰는 게임의 `user.trust`, 독립 구단은 없음), 수요 계산, 겨울 이직 제안(막힌 경우 난수 없이 0건), 답변에 따른 변화 |
| `src/content/systems/systems.ts` | 운영 시스템 6종의 자료형, 목록, 순수 함수 |
| `src/i18n/content-messages.tsv` | 클럽 콘텐츠 문구 165개의 ko·en·ja(`port.content.*` 키). 기틀 코드의 이름은 모두 `k('port.content…')`로 바뀌었고, 게임 시설 11종의 이름은 게임의 `league.facilities.*` 키를 그대로 씀. `scripts/sync-port-messages.mjs`가 `port-messages.tsv`와 이 파일을 함께 읽음 |
| `tests/club-content.test.ts` | 위 기틀의 테스트 12개. 게임 시설 수치 일치, 세이브 이전 시 효과 불변, 공사 한 번에 하나, 효과 상한, 독립·연고지 투자 연동, 장비 화면은 새 데이터만, 장비 단계가 함께 열림, 건물 아이콘·모양이 겹치지 않음, 그리기 연산 예산(건물 전부 배치 포함) |
| `src/match/vendor/stadium.js` | 3D 중계 최적화 2건(4장 C7). `VENDOR_NOTES.txt`에 기록했습니다 |

검증: `npx tsc --noEmit` 통과, `npm run i18n:guard` 통과(critical·major 0), `tests/club-content.test.ts`(12) 통과, 전체 테스트 결과는 커밋 메시지와 `docs/CLUB-CONTENT-STEP0.md`(C0)에 남깁니다. 그리기 시간은 브라우저에서 900×560 한 장에 캠퍼스 약 4~6ms, 도시 약 6ms(첫 장은 배경 캐시 포함 약 14~17ms), 건물 34종을 모두 놓은 1400×900 캠퍼스는 약 5ms였습니다.

---

## 3. 반드시 지킬 규칙

리그 프로필 인계서(`docs/LEAGUE-PROFILE-HANDOFF.md` 3장)의 규칙을 그대로 따릅니다. 이 작업에서 특히 중요한 것은 아래입니다.

1. **결정성.** 새 난수는 새 흐름(`hashUnit`/`rng`에 새 이름표, 예: `club-content:offers:<year>`)에서만 뽑습니다. 기존 흐름에서 뽑는 순서와 횟수를 바꾸지 않습니다.
2. **결과가 바뀌는 단계는 묶어서 버전을 올립니다.** C1·C2b·C3·C4·C5·C6은 결과를 바꿉니다. 이 묶음이 끝날 때 `SIM_VERSION`을 한 번 올리고 `npm run golden:write`를 실행합니다. 그 전에 KBO golden이 바뀌는 커밋은 만들지 않습니다(기능 플래그로 꺼 둔 채 개발합니다).
3. **기존 세이브.** 새 칸(`campus`, `equipment`, `investments`, `city`, `standing`, `policies`, `museum`)은 모두 선택 항목입니다. 없으면 지금 동작을 그대로 따릅니다. 기존 시설 목록은 C1의 이전 함수로 지도에 옮깁니다. `tests/compat/shared.ts`의 모든 세이브가 계속 열리고 진행되어야 합니다.
4. **리그 프로필 대응.** 금액은 KBO 저장 단위(만 원)로 적혀 있습니다. NPB·MLB에서는 프로필의 통화와 금액 배율로 바꿔 씁니다. 다른 리그에서 KBO 숫자를 그대로 쓰지 않습니다. 리그마다 막을 시설(예: 해외 아카데미는 MLB 전용, 상무 관련은 KBO 전용)은 프로필의 기능 플래그로 정합니다.
5. **`src/draftroom/*.js` 수정 금지.** 원본 Draft Room 코드는 지금처럼 그대로 둡니다.
6. **원본 렌더러(`src/match/vendor/`)를 고치면 `VENDOR_NOTES.txt`에 기록합니다.** 기록에 없는 움직임(태그 위치, 송구 경로)은 만들어 내지 않습니다. 외부 배포 빌드에 넣지 않는다는 결정(리그 프로필 로드맵 D7)도 그대로입니다.
7. **언어.** 화면 문구는 ko/en/ja를 모두 채웁니다(C9 뒤에는 es까지).
   - 클럽 콘텐츠의 새 문구는 `src/i18n/content-messages.tsv`에 한 줄(key, ko, en, ja)로 넣고 `npm run i18n:sync`를 돌린 뒤, 코드에서는 `k('port.content.…')`로 씁니다(시뮬레이션·세이브는 한국어 원문). 화면은 `t()` 또는 `displayText(label)`로 보여줍니다. 지도는 `campusWorld({ …, text: displayText })`.
   - 게임 시설 11종의 이름은 게임의 `league.facilities.*` 키를 그대로 씁니다. 다른 리그에서는 `facilitySpec(kind).label`(프로필 용어)을 보여줍니다.
   - 같은 한국어 문구는 같은 번역이어야 합니다(sync 스크립트가 검사). 이미 게임에 있는 문구는 그 번역을 따릅니다.
   - 커밋 전 `npm run i18n:guard`(critical·major 0). `npm run build`가 이 검사를 먼저 돌립니다.
   - 병합할 때 `src/i18n/locales/*.json`, `ko-types.ts`, `desktop/messages.json`이 충돌하면 어느 쪽이든 받은 뒤 `npm run i18n:sync`로 다시 만듭니다(원본은 TSV와 코드).
8. **가상 명칭.** 장비, 구단, 인물은 실제 제품명이나 실명을 쓰지 않습니다(`realKind`는 문서용 주석).
9. **줄바꿈 보존.** CRLF 파일과 LF 파일이 섞여 있습니다. 스크립트로 고칠 때는 바이트로 읽고, 원래 줄바꿈으로 씁니다.
10. **성능 예산.** 이 작업으로 늘어나는 시즌 진행 시간은 5% 이내여야 합니다(`scripts/perf.ts`로 전후 비교). 투구마다 실행되는 코드는 C2b의 측정 데이터 기록만 허용하며, 그것도 난수 없이 이미 있는 값에서 계산합니다.


## 3.5 기존 게임과의 정합 (충돌 금지 표)

새 콘텐츠가 이미 있는 시스템과 겹치는 곳에서는 **기존 시스템이 기준**입니다. 아래와 다르게 만들어야 할 것 같으면 멈추고 묻습니다.

| 기존 시스템 | 위치 | 새 콘텐츠가 따르는 방식 |
|---|---|---|
| 구단 독립(구단 인수) | `league/spending.ts` `independence`, `user.independent` | 모기업 종류별 일시불(KBO: 대기업 6,000억, 중견 4,000억, 네이밍·시민 3,000억; 다른 리그는 프로필 `economy.spending.independence`), 비시즌만, `firing`이 잠긴 시나리오 불가. **지분 분할 인수는 만들지 않음.** 도시 지도와 구단 호텔은 `user.independent`로 열림 |
| 독립 구단의 결과 | `parent.ts`, `finance.ts`, `budgetask.ts`, `ownerask.ts`, `market.ts` | 모기업 지원·목표·해임·구단주 요구·자금 회수 없음. 이사회 신뢰 미터, 구단주 사건 카드, 구단주 관련 효과는 독립 구단에 표시·적용하지 않음(`eventsFor(true)`, `Standing.board = null`) |
| 연고지 투자 | `spending.ts` `city`(3단계, 겨울 한 번, `fade`, 시장 크기) | 모든 구단에 그대로. 도시 개발 사업은 같은 겨울 기회(`spending.cityYear`)를 쓰고 `cityCount`를 올리며, 팬 기반 효과는 같은 `fade`로 줄어듦 |
| 시설 11종 | `league/facilities.ts` | 가격·유지비·공사 기간·효과는 게임 값(`levels.ts`). 한 번에 공사 하나, 비시즌에만 시작, 역사 모드는 `FEATURE_FROM`. 구장 개선 5종은 구장의 부분. 기존 시설 효과는 공사 방해로 줄지 않음. 새 시설은 상한(`EFFECT_CAPS`) 안에서 더함 |
| 구장 이전 | `relocation.ts` | 지금 이전 시 시설 수준이 유지되므로, 캠퍼스도 건물 수준을 유지한 채 새 부지에 같은 배치로 옮김(독립 구단은 모기업이 없어 이전 제안 대상이 아닌지 C4에서 확인) |
| 12구단으로 이동 | `clubmove.ts` | 캠퍼스·투자·도시는 옛 구단의 것(남음). 새 구단은 시작 캠퍼스. 이직 제안 수락도 같은 이동 규칙을 씀. 목표가 있는 시나리오 중에는 이직 제안 없음 |
| 전세기·원정 숙소 | `spending.ts` `charter`, `charterShare` | 구단 전용기는 전세기를 대신(둘 다 적용 안 됨). 원정 피로 감소는 전세기·전용기·캠퍼스·도시를 합쳐 최대 50% |
| 팬 감사제, 고교 후원 | `spending.ts` `fanDay`, `schools.ts` | 그대로. 같은 일을 하는 투자(자선 경기, 기부의 유망주 보너스)는 넣지 않음 |
| 모기업 자금 회수, 구단주 송금 | `sweep.ts`, `spending.ts` `gift` | 그대로. 배당을 요구하는 사건 카드는 넣지 않음 |
| 모기업 신뢰 | `parent.ts` `user.trust` | 이사회 신뢰 미터 = 이 값. 새 값을 만들지 않음 |
| 감독 성향·라인업 | `staff.ts` `ManagerStyle`, 라인업 카드 | 경기 전술은 정책 카드에 넣지 않음(스몰볼, 불펜 야구 제외) |
| 분석 코치·스카우트 디렉터 | `staff.ts` | 효과 그대로. 장비·시설 효과는 그 위에 더하고 상한 안 |
| 컴바인 | `combine.ts` | 측정값은 모든 구단 공개 그대로. 장비는 컴바인 밖·이전 학년 측정만 엶 |
| 서번트 | `ui/Savant.tsx`, `savant.ts`, `tracking.ts` | 지금 보이는 모든 값은 모든 구단·모든 선수에 무료. 장비 화면은 `needs`가 있는 새 데이터만 |
| 트레이드 마감 | `rules().trade.deadline`, `trade.ts` `TRADES.ai` | 날짜와 규칙은 그대로. 마지막 사흘에 기존 AI 트레이드를 더 자주 부를 뿐 |
| 클럽하우스 | `views.ts` `clubhouse`(표시 전용) | 관계도는 경고 표시만, 새 분위기 수치 없음 |
| 기록·영구결번 | `feats.ts`, `milestones.ts`, `awards.ts`, `legacy.ts` | 박물관은 이 기록을 읽기만 함 |
| 시나리오 | `scenarios.ts` `locked`, 각 시나리오의 금지 사항 | 시나리오가 잠근 설정과 금지된 행동을 새 콘텐츠가 우회하지 않음. 특히 `firing` 잠금 → 독립 불가 → 도시 지도 불가, `stadium`·`cityId` 잠금 → 구장 이전·부지 이동 불가. 시나리오의 승리 조건 계산(돈, 관중, 성적)에 새 수입이 들어가는지 C8에서 시나리오별로 확인하고, 조건이 쉬워지는 시나리오는 그 시나리오에서 해당 투자를 막음 |
| 역사 모드 | `era.ts` `playsHistory`, `FEATURE_FROM` | 현대 시설·장비는 연도부터(`from`) |
| 다른 리그 | `rules/profile.ts` | 금액은 프로필 통화·가격 정책으로. 해외 아카데미는 프로필이 허용할 때만 |

---

## 4. 단계

### 4.0 진행 상황 (2026-11-07, Claude가 먼저 진행한 것)

| 단계 | 상태 | 커밋 | 남은 것 |
|---|---|---|---|
| CF 게임 글꼴 | 끝남 | `0a7f5d2`, `27ce979` | 데스크톱 패키징 화면 점검(ko·en·ja) |
| C2a 서번트 무료 화면 | 끝남 | `948a5d1` | 볼카운트별 결과·구종×카운트 득점 가치(카운트별 합계 기록이 필요, C2b와 함께) |
| C7 3D 중계 | 일부 | `71afeb7` | R1은 "움직이지 않은 표시는 다시 쓰지 않음"으로 대신했고 R5는 끝남. R2·R3·R4·R6·R7 남음 |
| C9 ES1 용어집·문체 | 끝남 | (이 커밋) | ES0은 리그 프로필 병합 뒤(`docs/SPANISH-LOCALE-PLAN.md`) |

- 기존 브라우저 스모크(`tests/browser/smoke.mjs`)는 이 브랜치와 기준 브랜치 모두에서 첫 화면(리그 선택)에서 멈춥니다. 리그 선택 화면이 생긴 뒤 스모크가 따라가지 못한 기존 문제이므로 C0에서 고칩니다.

### C0: 기준 맞추기

- 리그 프로필 작업이 11단계까지 끝나고 `main`에 병합되면, `club-content`를 `main` 위로 옮깁니다(rebase 또는 merge, 사용자 결정). 충돌은 `src/match/vendor/stadium.js`, `VENDOR_NOTES.txt`와 생성 파일(`src/i18n/locales/*.json`, `ko-types.ts`, `desktop/messages.json`: 3장 7번처럼 다시 만듦)뿐이어야 합니다.
- 리그 프로필 쪽이 이사회 토대(`docs/LEAGUE-BOARD-HANDOFF.md` B0)를 가져가 `port-messages.tsv`에 `content.lboard.*` 줄을 붙였다면, 같은 키가 두 번 생기므로 `content-messages.tsv`의 `content.lboard.*` 줄을 지웁니다. `src/content/board/agenda.ts`와 그 테스트는 양쪽이 같아야 합니다(다르면 리그 프로필 쪽을 따름).
- 옮긴 뒤 전체 테스트를 돌려 새 기준선을 기록합니다(`docs/CLUB-CONTENT-STEP0.md`).
- 리그 프로필 작업이 끝나기 전이면 C2a와 C7(표시만 바뀌는 단계)만 먼저 진행해도 됩니다.

### C1: 구단 캠퍼스

| 할 일 | 위치 |
|---|---|
| 세이브 칸 `campus?: CampusState` (사용자 구단만) | `src/league/state.ts`, `src/save/migrate.ts` |
| 기존 시설 목록 → 지도 이전: `campus/legacy.ts` `fromFacilities`(이미 있음). 모든 호환 세이브에서 효과 합계가 같아야 함 | `src/save/migrate.ts`에서 호출 |
| 지금 `league/facilities.ts`의 효과 읽는 곳을 `campusEffects()` 합계로 바꿈. 이전 직후 결과가 같으면 이 단계는 결과를 바꾸지 않음 | `facilities.ts`, `fans.ts`, `finance.ts`, `development.ts`, `injuries.ts` |
| 새 시설과 이웃 효과 적용(결과 변경, 기능 플래그) | 위와 같음 |
| 건설: 겨울 결산에서 비용 지불, `readyIn` 도달 시 완공, 부지 매입과 시유지 임대(도시 호감도 필요) | `league/offseason.ts`, `league/ballpark.ts` |
| 화면: 사무실 화면의 시설 칸을 3D 지도로. `createSceneCanvas` + `campusWorld` 래퍼 Preact 컴포넌트(마운트 시 생성, 언마운트 시 `destroy`), 회전·확대(화면 맞춤 기준)·선택, 낮·저녁·밤(경기 시간대와 맞춤), 시설 목록, 구장 개선 칸, 정보 칸, **아이콘 범례**(`glyph`, `badgeColor`로 그림, 시설 목록 버튼에도 같은 아이콘), 이름표는 `text: displayText`. 표시 언어가 바뀌면 다시 그림(`onLocale`). 목업의 동작을 따름 | `src/ui/Office.tsx`, 새 `src/ui/CampusMap.tsx` |
| AI 구단: 지금처럼 시설을 가진 것으로 봄(지도 없음) | — |

**완료 조건**
- 이전 테스트: 모든 호환 세이브에서 이전 전후 효과 합계가 같습니다.
- 지도 그리기는 1280 폭 데스크톱에서 1회 8ms 이하, 390 폭 모바일 에뮬레이션에서 16ms 이하입니다(배경 캐시 후, `performance.now`로 측정).
- 3개 언어 화면에서 넘침이 없습니다.
- 건물 아이콘과 모양이 겹치지 않는다는 테스트(`signatures.ts`)를 새 건물을 넣을 때도 지킵니다. 새 건물은 고유한 아이콘과, 같은 구역에서 겹치지 않는 벽 색·지붕을 받습니다.

### C2a: 서번트 무료 신규 화면 (결과 변화 없음)

- `views.ts`의 `gate: free` 9종을 `ui/Savant.tsx`에 추가합니다.
- 데이터는 이미 있는 함수(`tracking.trackingOf`, `battedball`, `pitchfeed`, `runvalue`, `zones`, `gamelog`)에서 계산합니다.
- 차트는 지금 서번트처럼 SVG로 그립니다. 목업의 차트 모양(무브먼트 산점도와 리그 평균 타원, 릴리스 포인트, 구속 분포 능선, 타구 유형 막대, 기대 대 실제, 이동 xwOBA, 카운트 표, 구종×카운트 열지도, 리더보드)을 따릅니다.
- **완료 조건:** 표시만 바뀌므로 KBO golden이 같습니다. 화면별 스냅샷 테스트와 3개 언어 문구가 있습니다.

### C2b: 장비와 측정 데이터

| 할 일 | 내용 |
|---|---|
| 세이브 칸 `equipment?: string[]` | 설치한 장비. 분석원 수는 `analystsFor(데이터센터 단계, 분석 코치 능력)` |
| 단계 규칙 | 같은 단계의 장비는 같은 선행 장비와 같은 역사 연도로 **함께 열림**(`TIER_NEEDS`, `TIER_FROM`). 장비 화면에서는 단계 칸 전체가 함께 밝아지고, 잠긴 단계에는 "레이더와 초고속 카메라가 필요"처럼 단계 조건을 한 줄로 보여줌. 분석원이 모자라 설치할 수 없을 때는 데이터센터 단계를 올리라는 안내 |
| 측정 데이터 기록 | `views.ts`의 `needs` 항목(타구 속도·발사각 개별 기록, 투구 간격, 홈→1루, 추가 진루, 잡을 확률, 경로 효율, 배트 스피드, 스윙 길이, 정타, 어택 앵글, 팔 각도 변동)을 엔진이 기록. **새 난수 없이** 이미 있는 값(타구 결과, 능력치, 선수 id 해시)에서 결정적으로 계산. 경기 기록 크기 증가는 경기당 5% 이내 |
| 스카우트 범위 | `canRead(owned, scope)`로 다른 구단 선수, 아마추어, 해외 선수의 측정 데이터 표시를 가림. 기록 자체는 모든 경기에서 남김(나중에 장비를 사면 과거 기록도 보임) |
| 화면 | 장비 트리(사무실 화면 또는 서번트의 "분석 장비" 탭), 잠긴 화면은 흐리게 보이고 필요한 장비를 표시 |
| 장비 효과 | 신구종 성공률(`newpitch.ts`), 부상 위험 신호(`injuries.ts`에 경고 알림만, 확률 변경 없음), 수비 위치 선정(`fielding`), 배트 센서 훈련 프로그램(`drills.ts`). 결과 변경 묶음에 포함 |

**완료 조건**
- 측정 데이터 기록을 켜도 경기 결과(점수, 순위, 선수 기록)가 같습니다. golden 해시가 저장 상태 전체를 포함해서 바뀐다면, 결과 값이 같다는 비교 테스트를 만들고 보고서에 이유를 적습니다. 그래도 `SIM_VERSION`은 C8에서 한 번만 올립니다.
- 장비 효과는 기능 플래그 뒤에서만 동작합니다.

### C3: 투자처

- 세이브 칸 `investments?: { id: string; since: number; count?: number }[]`
- 결산(`finance.ts`)에 "투자 수익", "보험금", "투자 유지비" 줄을 추가합니다. 배당은 `dividendFor`, 무작위 수익은 구단 전용 새 흐름에서 뽑습니다.
- 보험은 해당 사건(60일 이상 부상, 우천 취소, 시설 피해)이 생긴 시점에 기록하고, 결산에서 지급합니다.
- 화면은 사무실의 재정 칸에 "투자" 묶음을 추가합니다(분류 필터, 계획 합계, 회수 기간).
- 지금 `spending.ts`의 사용처(격려금, 전세기, 팬 감사제, 연고지 투자, 구단 독립, 구단주 송금)와 `schools.ts`의 고교 후원은 그대로 둡니다. 전용기를 사면 전세기 항목을 숨기고 `charterShare`가 전용기를 반영합니다(겹치지 않게).
- 구단 자체의 지분 투자는 없습니다(구단 독립이 그 역할).

### C4: 연고 도시 (구단 독립 위에)

- 구단 인수는 게임의 **구단 독립**(`spending.ts` `independence`) 그대로입니다. 새 인수 방식을 만들지 않습니다.
- `user.independent`가 있으면 연고 도시 지도가 열립니다. 독립 전에도 지도는 흐리게 보여 주고, 연고지 투자(기존 3단계)는 모든 구단이 그대로 씁니다.
- 개발 사업은 `startProject`로 시작합니다: `spending.cityYear`(겨울 한 번)와 `cityCount`(감쇠)를 연고지 투자와 함께 씁니다. 팬 기반 효과는 `SPEND.city.fade ** cityCount`로 줄어들고, 새 효과(유동 인구, 상권·스폰서 수입, 원정 피로)는 `cityEffects()`로 `fans.ts`와 `finance.ts`에 들어갑니다.
- 구매는 원장에 `capital: true`로 기록합니다(연고지 투자와 같음).
- 도시 호감도는 지역 투자, 이사회 사건 카드, 축제 참석으로 오르고, 지하철역 같은 요청 사업은 호감도와 결정적 추첨으로 승인됩니다.
- 구단 호텔(캠퍼스)도 독립 구단에서 열립니다. 시유지 임대는 독립과 상관없이 도시 호감도로 협상합니다.

### C5: 평판과 이직 제안

- 세이브 칸은 `industry?: number`(업계 인맥) 하나뿐입니다. 이사회 신뢰는 게임의 `user.trust`(독립 구단은 없음), 팬 지지는 `fans.ts`의 관심과 인기에서 읽습니다. 업계 인맥은 트레이드 성사, 약속 이행(FA 약속, 트레이드 요청 존중), 에이전트 거래에서 오르내립니다.
- 업계 인맥은 AI 구단의 트레이드 수락 판단(`trade.ts`)에 작은 계수(±5% 이내)로 들어갑니다.
- 겨울 결산 뒤 `winterOffers()`로 제안을 만듭니다. 후보는 그해 성적과 재정이 나쁜 AI 구단입니다.
- **수락:** 게임에 이미 있는 12구단 이동(`clubmove.ts`)의 규칙으로 옮깁니다(무엇이 함께 가고 무엇이 남는지 같음). 그 구현이 "새로 창단하는 12구단"에만 맞춰져 있으면, 기존 AI 구단으로 옮기는 경우에 필요한 차이(그 구단의 장부·구단주·시설을 이어받음)를 조사해 `docs/CLUB-CONTENT-STEP5.md`에 적고, 위험이 크면 "수락"은 빼고 거절·소문만 넣은 뒤 사용자에게 묻습니다. 목표가 있는 시나리오 중과 12구단 창단 겨울에는 제안이 없습니다(`blocked`).
- 단장 개인 생활(자산, 일정, 스트레스, 가족)은 만들지 않습니다.

### C6: 운영 시스템 6종

| 시스템 | 연결 | 실행 시점 |
|---|---|---|
| 시즌 정책 카드 | 세이브 칸 `policies?: string[]`(3장). 프런트 결정만(경기 전술 없음). 효과는 기존 계수에 곱하고 상한 안(`development.ts`, `fans.ts`, `trade.ts`의 AI 평가). 시즌 중 교체는 이사회 신뢰 8(독립 구단은 시즌 중 교체 불가) | 시즌 시작, 교체할 때 |
| 이사회 사건 카드 | 지금 `ownerask.ts`의 요구를 두 갈래 카드로(`owner: true`). 독립 구단은 도시·팬 카드만(`eventsFor`). 자금 회수·송금과 겹치는 카드 없음. 조건 검사는 경기일 1회 | 경기일 1회 |
| 구단 박물관 도감 | 기록(`feats.ts`, `milestones.ts`, `awards.ts`, `legacy.ts`)이 생길 때 전시물 획득. 전시 칸은 캠퍼스 박물관 단계, 효과는 `exhibitValue` | 기록이 생길 때 |
| 트레이드 마감일 | 마감 사흘 전부터 AI 제안을 하루 네 번(지금 트레이드 AI를 그 시점에 더 부름). 두 시간대 안에 답하지 않으면 사라짐. 시간대는 화면의 시계이고 시뮬레이션 날짜는 그대로 | 마감 전 사흘 |
| 시즌 명장면 | 시즌 종료 시 우리 경기의 플레이 기록에서 `reelOf`로 다섯 장면을 고르고, 저장된 중계 기록(trace)으로 다시 재생. 기록이 없는 옛 세이브는 글로만 보여줌 | 시즌 종료 1회 |
| 선수 관계도 | `relationGraph`의 재료를 `family.ts`, `rivals.ts`, 멘토 이벤트(`life.ts`), 같은 팀 연수에서 모음. 트레이드 확인 창에 `tradeShock` 경고. 클럽하우스 분위기 반영은 작은 계수 | 화면을 열 때, 트레이드 확인 때 |

### C7: 3D 중계

**이미 적용(기틀 커밋):**
- 구운 직후 WebGL 컨텍스트 반납(`WEBGL_lose_context`)과 캔버스 해제
- 구운 이미지 캐시를 LRU 24장으로

**진행할 최적화** (위에서부터)

| # | 내용 | 위치 |
|---|---|---|
| R1 | 공·주자·수비수 위치를 `left/top %` 대신 `transform: translate`로. 상자 크기는 `ResizeObserver`로 한 번만 읽음 | `vendor/field_live.js` `place()` |
| R2 | `toDataURL` 대신 `toBlob` + `URL.createObjectURL`. 캐시에서 빠질 때 `revokeObjectURL`. 굽기가 비동기가 되므로 첫 화면은 SVG 평면 구장 또는 이전 이미지를 보여줌 | `vendor/stadium.js`, `FieldStage.tsx` |
| R3 | 다음 경기 구장을 `requestIdleCallback`으로 미리 굽기 | `MatchRelay.tsx` |
| R4 | 중계 품질 설정(저·중·고): 그림자 맵 1024/2048, MSAA 2/4, 피사계 심도·블룸 끄기, 화면 배율 상한 1.5/2. 기본값은 기기 성능(`navigator.hardwareConcurrency`, 화면 폭)으로 | `vendor/gl3d.js`(옵션 인자로), `ui/DisplaySettings.tsx` |
| R5 | 중계가 화면 밖이면 애니메이션 정지(`IntersectionObserver`), 탭이 숨겨지면 정지(`visibilitychange`). 지금의 마감 타이머(끝나면 반드시 마지막 장면) 동작은 유지 | `vendor/field_live.js`, `MatchRelay.tsx` |
| R6 | 구장 메시(`parkMesh.build`)를 모양·시간대 키로 캐시 | `vendor/stadium.js` |
| R7 | OffscreenCanvas와 워커로 굽기(벤더 코드가 `window`에 기대므로 마지막, 효과가 확인되면) | `src/worker/` |

**보이는 개선**
- 카메라 추가: 중견수 뒤 투구 시점, 내야 시점. 카메라마다 한 장씩 굽습니다(실시간 3D 아님).
- 투구 궤적과 터널링: 추적 데이터로 곡선을 SVG로 겹쳐 그리고, 직전 투구와 비교합니다.
- 스트라이크 존 작은 창: `PitchSequence.tsx` 재사용
- 선수 표시(팀 색, 등번호)
- 관중 밀도(그날 관중 비율 5단계를 굽기 키에 추가)
- 날씨 겹침(비·안개 CSS)
- 하단 자막(타자 시즌 성적, 승리 확률)
- 시즌 명장면 다시보기(C6)

**완료 조건:**
- 중계 화면 메모리와 프레임 시간을 전후 비교합니다(`scripts/mobile-perf.mjs`, 390 폭 기기 에뮬레이션).
- 한 경기 진행 중 구장 굽기 횟수는 카메라 수 이하입니다.
- `tests/match-port.test.ts`와 `tests/match-trace.test.ts`가 통과합니다.

### CF: 게임 글꼴 교체 (표시만, 결과 변화 없음)

사용자가 목업(리그 시나리오 북, 프런트오피스 구상)의 글꼴을 게임에 쓰기로 했습니다. 지금 게임은 Pretendard(`src/presentation/fonts.css`, `public/assets/fonts/pretendard`)를 모든 글자에 씁니다.

| 역할 | 글꼴 | 굵기 | 쓰는 곳 |
|---|---|---|---|
| 본문 (ko·en·es) | **IBM Plex Sans KR** | 400, 500, 600 | 모든 화면의 기본 글자(지금 `--game-text-font` 자리) |
| 본문 (ja) | **Noto Sans JP** | 400, 600 | `html:lang(ja)`일 때 앞에 둠(지금 Pretendard JP 자리) |
| 제목 | **Do Hyeon** | 400 | 화면 제목, 시나리오 제목, 탭 제목, 카드 제목. 새 토큰 `--game-display-font`. 일본어에는 글리프가 없으므로 ja에서는 Noto Sans JP 600으로 대체 |
| 숫자·기록 | **IBM Plex Mono** | 500 | 순위표, 박스스코어, 금액, 서번트 수치 등 숫자 열. 새 토큰 `--game-number-font`와 `font-variant-numeric: tabular-nums` |

- **라이선스:** 넷 모두 SIL Open Font License 1.1이라 Steam 배포와 동봉이 가능합니다. 글꼴 파일을 고치지 않고 공식 배포본(woff2) 그대로 `public/assets/fonts/<글꼴>/`에 넣고, 각 폴더에 `LICENSE.txt`(OFL 원문)를 두고, `ATTRIBUTION.txt`, `provenance.json`(받은 곳, 버전, 해시), `scripts/collect-notices.mjs`의 고지 목록에 Pretendard처럼 추가합니다.
- **불러오기:** 데스크톱은 오프라인이므로 Google Fonts CDN을 쓰지 않고 로컬 파일만 씁니다(`@font-face`, `font-display: block`은 지금과 같게).
- **글자 범위:** 한국어 본문 글꼴이 크므로 굵기는 위 표만 넣습니다. 번들 크기 변화를 보고서에 적습니다. 스페인어(C9)의 á é í ó ú ñ ü ¿ ¡가 네 글꼴에 모두 있는지 확인하고, 없으면(특히 Do Hyeon) 해당 글자만 본문 글꼴로 대체되도록 글꼴 목록을 둡니다.
- **바꾸는 방법:** `fonts.css`의 `--game-text-font`를 바꾸고 제목·숫자 토큰을 추가합니다. 원본 UI 스타일은 지금처럼 이 파일 한 곳에서 덮어씁니다. Pretendard는 마지막 대체 글꼴로 남깁니다.
- **3D 지도 이름표와 중계 자막:** `src/content/iso/scene.ts`의 이름표 글꼴 목록과 중계 자막도 같은 토큰의 글꼴 이름을 씁니다(캔버스는 CSS 변수를 읽지 못하므로 글꼴 이름을 직접 적음).
- **완료 조건:** ko·en·ja 화면 점검(1440px·390px)에서 넘침, 잘린 글자, 두부(□) 문자 없음. 글꼴 교체 전후 스크린샷을 `docs/localization/screens/`에 남김. KBO golden 불변. 리그 프로필 병합 전에도 진행할 수 있습니다.

### C8: 마무리

- 3개 언어 전부, `i18n:guard`(critical·major 0). 클럽 콘텐츠 문구는 모두 `content-messages.tsv`에 있어야 함
- 밸런스: 10시즌 자동 진행(KBO·NPB·MLB 각 시드 3개)에서 다음을 확인합니다.
  - 구단 자금이 계속 쌓이기만 하거나 바닥나지 않는지
  - 캠퍼스 효과의 합이 한도(성장 +25%, 부상 −30%, 관중 +20%) 안인지
  - 구단 독립 도달 시점의 분포(새 수입 때문에 지금보다 지나치게 빨라지지 않는지)
  - 시나리오별 승리 조건이 새 수입·효과로 쉬워지지 않는지(3.5장)
- 전체 테스트, 브라우저 smoke, 데스크톱 패키징
- `SIM_VERSION` 올림, golden 다시 쓰기, 호환 세이브 픽스처 추가
- 최종 보고: `docs/CLUB-CONTENT-FINAL.md`

### C9: 스페인어

`docs/SPANISH-LOCALE-PLAN.md`를 따릅니다(ES0~ES6). 요약:
- 중남미 중립 스페인어(es-419 기준), tú, 중남미 야구 중계 용어(용어집 초안이 계획서 4장에 있음). 빠진 문구는 es → en → ko 순으로 대체.
- 리그 프로필과 C0~C8이 끝나 키가 더 늘지 않을 때 시작합니다. ES0(구조: `Locale`에 es, 언어 파일 동적 import, TSV 5열 허용, 검사 언어 목록)과 ES1(용어집·문체 안내)은 결과와 키를 바꾸지 않으므로 먼저 해도 됩니다.
- 동결된 미국 모듈과 세이브 형식은 바꾸지 않습니다(미국 세이브의 팀 이름은 es 화면에서 en을 씀).
- 완료 조건: es 키가 ko와 같고 `i18n:guard`(es 포함) critical·major 0, 원어민 검수 기록, es 화면 점검(1440px·390px) 통과, golden 그대로, 첫 화면 번들 크기가 ES0 전보다 크지 않음, 데스크톱 메뉴와 Steam 소개문 es.
- 보고: `docs/CLUB-CONTENT-STEP9.md`(또는 단계별 `ES<n>`)

---

## 5. 단계 보고와 진행 방식

- 단계마다 `docs/CLUB-CONTENT-STEP<n>.md`를 씁니다. 형식은 리그 프로필 STEP 보고서와 같습니다(변경 경계, 분류, 검증, 고정 값).
- 커밋마다 `npx tsc --noEmit`과 빠른 확인 테스트를 돌립니다. 빠른 확인 테스트는 KBO golden, projection, 프로필, `club-content`, match 테스트입니다. 단계 끝에는 전체 테스트를 돌립니다.
- 멈추고 물어볼 때:
  - C5의 구단 이동이 세이브 구조상 위험할 때
  - 성능 예산을 넘을 때
  - 표시만 바뀌어야 하는 단계에서 KBO golden이 바뀔 때
  - `src/draftroom/*.js`를 고쳐야만 할 때
- `main` 병합과 push는 하지 않습니다.

## 6. Codex에 붙여 넣을 지시문

```
작업 폴더: C:\Users\ywoo0\Documents\Codex\2026-10-25\new-chat\work\port-project-content (브랜치 club-content)
docs/CLUB-CONTENT-HANDOFF.md를 끝까지 읽고, 규칙을 지키며 진행해 주세요.
리그 프로필 작업이 main에 병합되기 전이면 C7의 남은 최적화(R2·R3·R4·R6·R7)만 진행하고(C2a, CF, C7의 R1·R5, ES1은 끝남, 4.0장), 병합된 뒤에는 C0부터 C9까지 순서대로 진행해 주세요. C9는 docs/SPANISH-LOCALE-PLAN.md를 따릅니다.
- 새 문구는 src/i18n/content-messages.tsv에 ko/en/ja로 넣고(C9 뒤에는 es까지) npm run i18n:guard를 통과시키세요.
- 결과가 바뀌는 단계(C1·C2b·C3~C6)는 기능 플래그로 꺼 둔 채 개발하고, C8에서 SIM_VERSION을 한 번에 올리세요.
- 단계마다 커밋, 단계 끝 전체 테스트, docs/CLUB-CONTENT-STEP<n>.md 보고서를 쓰고 다음 단계로 넘어가세요.
- 5장의 경우에만 멈추고 물어보세요.
- main 병합과 push는 하지 마세요.
```
