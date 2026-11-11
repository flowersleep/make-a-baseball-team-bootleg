# 스페인어 추가 계획 (C9, ES0 ~ ES6)

작성: 2026-11-07 · 브랜치 `club-content` · 인계서 `docs/CLUB-CONTENT-HANDOFF.md`의 C9 단계

게임 화면에 스페인어(`es`)를 네 번째 표시 언어로 추가하는 계획입니다. 지금의 ko·en·ja 구조를 그대로 넓히고, 시뮬레이션·세이브·결과는 바꾸지 않습니다.

---

## 최신 사용자 결정 (2026-11-11)

`CLUB-CONTENT-PENDING-DECISIONS.md` 8A 승인: 이번 버전은 전체 번역·자동 검사·화면 확인과 묶음별 50개 AI 재검토 후 스페인어를 **원어민 미검수 베타**로 공개한다. 아래 ES2/ES3의 사람 표본·원어민 검수는 후속 정식 검수 목표이며 이번 베타 완료를 막지 않는다. 사람 검수가 있었다고 기록하지 않는다.

## 1. 결정 사항

| 항목 | 결정 | 이유 |
|---|---|---|
| 언어 코드 | `es` 하나 (화면 표기 "Español") | 지역별 분리(es-ES, es-419)는 번역량을 두 배로 늘림 |
| 표준 | **중남미 중립 스페인어(es-419 기준)** | 야구 시장이 도미니카공화국, 베네수엘라, 멕시코, 쿠바, 푸에르토리코, 파나마, 니카라과에 있음. 스페인 표현(vosotros, ordenador 등)은 쓰지 않음 |
| 호칭 | **tú** (반말 2인칭) | 게임 UI의 일반적인 말투. 단장을 부를 때도 tú. 공식 문서체(usted)는 쓰지 않음 |
| 야구 용어 | 중남미 중계 용어 (4장 용어집) | jonrón, ponche, base por bolas, carrera limpia 등 |
| 숫자·날짜 | `Intl` 로케일 `es-419` | 천 단위 쉼표, 소수점 마침표(중남미 다수 관례). 날짜는 "12 de abril" |
| 금액 | 영어처럼 통화 기호와 축약(`₩350 M`, `$1.2 M`, `¥120 M`). "M"은 millones, 천 단위는 "mil" | 영어의 축약 금액 규칙(`runtime.ts`)을 재사용하고 낱말만 바꿈 |
| 인명 | 영어 로마자 표기를 그대로 사용 | 한국·일본 인명의 스페인어 표기 관례가 없음. `names/*.json`에 새 열을 만들지 않고 en을 읽음 |
| 빠진 문구 | es → **en** → ko 순으로 대체 | 스페인어가 없을 때 한국어보다 영어가 낫다 |
| 미국 모듈 | `src/leagues/us` 동결 유지. 미국 세이브의 팀 이름(`teamNames`)은 ko·en·ja만 있으므로 es 화면은 en 이름을 씀 | 동결 규칙 |
| 결과·세이브 | 바뀌지 않음. 언어 선택은 지금처럼 브라우저 설정(localStorage) | `k()`는 한국어 원문, 표시만 바뀜 |

## 2. 지금 구조에서 손볼 곳

| 위치 | 지금 | 바꿀 것 |
|---|---|---|
| `src/i18n/index.ts` | `Locale = 'ko' \| 'en' \| 'ja'`, `LOCALES` | `'es'` 추가. `t()`의 대체 순서를 es → en → ko로 |
| `src/i18n/runtime.ts` | en·ja JSON을 정적 import, 금액 규칙(en: ₩350M, ja: 億·万) | **언어 파일을 동적 import로 바꿈**(지금 en 0.9MB, ja 1.0MB가 모두 번들에 들어감. es까지 넣으면 첫 화면이 무거워짐). es 금액 규칙은 en 규칙에 소수점·천 단위 기호만 바꿔 씀. 인명 번역은 es일 때 en 열 사용 |
| `src/i18n/locales/es.json` | 없음 | 새 파일. 키는 ko.json과 같음(지금 11,292개, 리그 프로필과 클럽 콘텐츠가 끝나면 더 늘어남) |
| `src/i18n/port-messages.tsv`, `content-messages.tsv` | 4열(key, ko, en, ja) | 5열(key, ko, en, ja, es). `scripts/sync-port-messages.mjs`는 ES0에서 5번째 열을 선택으로 받고, ES3부터 필수로 검사 |
| `scripts/i18n-add.mjs` | translations.json에 en·ja 필수 | es도 필수(ES3부터) |
| `scripts/i18n-check.mjs` | ko 기준으로 en·ja 검사 | 검사 대상 언어를 목록으로 바꾸고 es 추가. es 전용 검사: 한글 잔존, 자리표시자, ICU 복수형(es는 one·other, 큰 수는 many), 용어집, 길이(영어 대비 1.35배 초과 경고), 물음표·느낌표 여는 부호(¿ ¡) 짝 |
| `src/i18n/glossary.json` | 항목마다 en·ja | `es` 배열 추가(4장) |
| `src/i18n/profiles/*.json` | 항목마다 ko·en·ja | es 추가 |
| `src/ui/LanguagePicker.tsx` | `LOCALES`를 돌며 표시 | 자동으로 es가 나옴. 표기 "Español" |
| `desktop/messages.json`, `src/desktop/bridge.ts` | Electron 메뉴와 대화상자 ko·en·ja | es 추가(`port.native.*` 키) |
| `desktop/save-files.cjs`, `src/save/summary.ts` | 미국 세이브 팀 이름 ko·en·ja 검사 | **바꾸지 않음**(세이브 형식). 화면에서 es일 때 en 이름을 고름 |
| 글꼴 | 한국어·일본어 글꼴 우선 | 라틴 문자는 지금 글꼴로 충분. 강세 문자(á é í ó ú ñ ü ¿ ¡)가 두부(□)로 나오지 않는지 확인 |
| `src/content/iso/scene.ts` 지도 이름표 | 글꼴 목록 | 그대로 쓰되, 긴 이름이 겹치면 생략되는 규칙이 이미 있음. 확대 시 모두 보이는지 확인 |
| 스토어·패키지 | Steam 소개문 ko·en·ja | es 소개문과 스크린샷(데스크톱 패키징 단계에서) |

## 3. 단계

리그 프로필 작업과 클럽 콘텐츠(C0~C8)가 끝나 키가 더 늘지 않을 때 시작합니다. 둘이 진행 중일 때 시작하면 세 작업이 같은 언어 파일을 고쳐 병합 충돌이 계속 납니다.

**진행 상황(2026-11-07):** ES1은 끝났습니다(`glossary.json`의 `es`, `docs/localization/ES-STYLE.md`). ES0은 **리그 프로필 병합 뒤**로 옮겼습니다. `Locale`에 `es`를 더하면 `Record<Locale, …>`를 쓰는 모든 표(NPB·MLB 프로필의 구단·도시 이름 등, 리그 프로필 브랜치에만 12곳 이상)에 es 칸이 필요해져, 병합 전에 하면 충돌이 커지기 때문입니다. ES0에서는 이 표들에 es를 en으로 채우는 대체(`es ?? en`)를 먼저 넣고 번역은 ES2에서 합니다.

### ES0: 구조 (결과 변화 없음)

**2026-11-09 진행 갱신:** 사용자 지정 순서(C2a → C7 → ES0 → ES1)에 따라 병합 전 ES0을 완료했다(`d320000`). 기존 이름/프로필의 세 언어 열은 `NameLocale`, 실제 메시지 언어는 `getDisplayLocale()`로 구분하므로 저장 형식과 동결 미국 모듈은 그대로다. 스페인어 선택은 개발 빌드에서도 숨긴다. 아래 ES2~ES6는 이번 완료 범위에 포함하지 않는다. 단계별 검사는 `CLUB-CONTENT-ES0.md`와 `CLUB-CONTENT-ES1.md`를 따른다.
- `Locale`에 `'es'` 추가, 대체 순서 es → en → ko, 언어 파일 동적 import, `es.json`은 빈 객체로 시작.
- TSV 5열 허용, i18n-check가 언어 목록을 받도록. 이때 es는 "번역 진행 중" 상태로 검사에서 제외하는 옵션(`--pending es`).
- 언어 선택 화면에는 ES5가 끝날 때까지 es를 숨김(개발 빌드에서만 보임).
- **완료 조건:** ko·en·ja 화면과 `i18n:guard` 결과가 그대로. 번들 크기는 동적 import 덕분에 지금보다 줄거나 같음.

### ES1: 용어집과 문체 안내
- 4장의 용어를 `glossary.json`에 넣고, `docs/localization/ES-STYLE.md`에 문체(tú, 중남미 중립, 존댓말 없음, 감탄 부호, 숫자·날짜 형식, 성별 일치 원칙)를 적습니다.
- 성별 일치: `{name}`이 들어가는 문장은 성별을 고정하지 않는 표현을 씁니다(예: "{name} firmó" ○, "{name} está contento" ✕ → "{name} está satisfecho/a"도 ✕, "{name} muestra satisfacción" ○). 선수는 모두 남성이지만 직원·기자·팬은 아닐 수 있습니다.

### ES2: 초벌 번역
- 묶음(네임스페이스)별로 번역합니다: `ui.*` → `league.*` → `port.*` → `draftroom.*` → 나머지. 원문은 영어를 기준으로 하고 한국어를 함께 봅니다(영어가 한국어를 줄인 곳이 있음).
- 자리표시자(`{name}`, ICU 복수형, 태그)는 그대로 둡니다. 묶음마다 `i18n:check --only es`가 critical 0이어야 다음 묶음으로 갑니다.
- 기계 번역을 쓰면 묶음마다 무작위 50개를 사람이 읽어 확인하고 결과를 `docs/localization/ES-BATCHES.md`에 남깁니다.

### ES3: 검수
- 우선순위: 시작 화면·튜토리얼·사무실 → 경기 중계 문자 → 뉴스·리포트 템플릿 → 계약·FA → 기록·시상 → 나머지.
- 원어민 검수(가능하면 야구를 아는 중남미 화자)가 우선순위 1~3을 읽습니다. 수정은 `qa-changes.json` 형식으로 남깁니다(ko·en·ja QA와 같음).
- 이 단계부터 TSV의 es 열과 `i18n-add.mjs`의 es가 필수입니다.

### ES4: 화면 점검
- `tests/browser/locales.mjs`에 es를 추가하고, 데스크톱 1440px·휴대폰 390px에서 모든 탭과 하위 화면을 돕니다(ko·en·ja QA와 같은 세이브 두 개: 시즌 중, FA 시장).
- 스페인어는 영어보다 평균 20~30% 깁니다. 가로 스크롤, 잘린 버튼, 두 줄로 넘친 표 머리를 고칩니다. 버튼은 줄임말보다 줄바꿈 허용을 우선합니다.
- 3D 캠퍼스·도시 지도 이름표, 서번트 차트 축 이름, 중계 자막을 따로 확인합니다.

### ES5: 데스크톱과 출시
- Electron 메뉴·대화상자(`desktop/messages.json`), 저장 파일 대화상자, 오류 창.
- Steam 소개문과 스크린샷 es. 언어 선택 화면에서 es를 보이게 함.
- `npm run build`, `build:steam`, 데스크톱 패키징 확인.

### ES6: 유지 규칙
- 새 문구는 처음부터 ko·en·ja·es 네 언어로 넣습니다(`i18n-add.mjs`, TSV 필수 열).
- `i18n:guard`에 es 포함(critical·major 0).

## 4. 용어집 초안 (glossary.json에 들어갈 es)

| 한국어 | English | Español |
|---|---|---|
| 단장 | GM | gerente general (GM) |
| 감독 | manager | mánager |
| 퓨처스리그 / 2군 | Futures | ligas menores / Futures (리그 프로필의 리그별 용어를 따름: KBO는 "Futures", NPB는 "liga de granja") |
| 육성선수 | development player | jugador de desarrollo |
| 외국인 선수 | foreign player | jugador extranjero |
| 평균자책점 | ERA | efectividad (PCL) |
| 타율 | AVG | promedio de bateo (AVG) |
| 출루율 | OBP | porcentaje de embasarse (OBP) |
| 장타율 | SLG | porcentaje de slugging (SLG) |
| 볼넷 | walk | base por bolas (BB) |
| 삼진 | strikeout | ponche (K) |
| 홈런 | home run | jonrón (HR) |
| 홀드 | hold | hold (HLD) |
| 세이브 | save | salvamento (SV) |
| 블론세이브 | blown save | salvamento desperdiciado (BS) |
| 끝내기 | walk-off | dejar en el terreno / walk-off |
| 한국시리즈 | Korean Series | Serie de Corea |
| 경쟁균형세 | competitive balance tax | impuesto de equilibrio competitivo |
| 샐러리캡 | salary cap | tope salarial |
| 포스팅 | posting | posteo |
| 아시아쿼터 | Asia quota | cupo asiático |
| 상무 | Sangmu | Sangmu (equipo del ejército) |
| 지명타자 | DH | bateador designado (BD) |
| 대타 / 대주자 | pinch hitter / pinch runner | bateador emergente / corredor emergente |
| 불펜 | bullpen | bullpen |
| 강판 | pulled | sacado del juego |
| 계약금 | signing bonus | bono por firmar |
| 연봉 조정 | salary arbitration | arbitraje salarial |
| 보상선수 | compensation player | jugador de compensación |
| 2차 드래프트 | secondary draft | draft secundario |
| 명예의 전당 | Hall of Fame | Salón de la Fama |
| 영구결번 | retired number | número retirado |
| 골든글러브 | Golden Glove | Guante de Oro |
| 토미존 | Tommy John | Tommy John |
| 구단 독립 | independence | independencia del club |
| 모기업 | parent company | empresa matriz |
| 서번트(화면) | Savant | Savant |

용어집은 i18n-check가 강제하므로, 표를 바꿀 때는 `glossary.json`과 이 표를 같이 바꿉니다.

## 5. 클럽 콘텐츠의 스페인어

클럽 콘텐츠(C0~C8)의 문구는 `src/i18n/content-messages.tsv`에 모여 있습니다(지금 165개). ES0에서 5번째 열을 만들고 ES2의 첫 묶음으로 번역합니다. 시설 이름 일부 예시:

| 키 | ko | es |
|---|---|---|
| `content.building.pitchLab` | 피칭 랩 | Laboratorio de pitcheo |
| `content.building.hitLab` | 타격 랩(배팅 터널) | Laboratorio de bateo (túneles) |
| `content.building.bullpenHall` | 불펜동(마운드 6면) | Bullpen techado (seis lomas) |
| `content.building.museum` | 구단 박물관·명예의 전당 | Museo y Salón de la Fama del club |
| `content.equipment.opticalTracking` | 광학 추적 시스템 | Sistema de seguimiento óptico |
| `content.equipment.motionCapture` | 마커리스 동작 분석 | Análisis de movimiento sin marcadores |
| `content.savant.evLaScatter` | 타구 속도×발사각 산점도(배럴 영역) | Velocidad de salida × ángulo de lanzamiento (zona barrel) |
| `content.policy.winNow` | 윈 나우 | Ganar ya |

## 6. 완료 조건 (C9 전체)

- `es.json`의 키가 ko.json과 같고 빈 값·한글 잔존·자리표시자 오류가 없습니다(`i18n:guard`에 es 포함, critical·major 0).
- 용어집 검사 통과, ES3 원어민 검수 기록이 있습니다.
- es 화면 점검(1440px·390px)에서 가로 스크롤, 잘린 라벨, 두부 문자가 없습니다.
- 시뮬레이션 결과와 KBO golden이 그대로입니다(표시만 바뀜). 세이브 형식이 그대로입니다.
- 번들 크기: 동적 import로 첫 화면 크기가 ES0 전보다 크지 않습니다.
- 데스크톱 메뉴와 Steam 소개문에 es가 있습니다.

## 7. 멈추고 물어볼 때

- 중남미 중립과 특정 국가 표현 사이에서 용어를 정하기 어려울 때(예: "pelotero" vs "jugador")
- 동결된 미국 모듈(`src/leagues/us`)이나 `src/draftroom/*.js`를 고쳐야만 할 때
- 세이브 형식을 바꿔야만 할 때
