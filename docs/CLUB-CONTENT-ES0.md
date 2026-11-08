# ES0 — 스페인어 표시 구조

2026-11-09 · `club-content` · C7 `b57b14d` 다음 단위

## 적용 범위

사용자의 지정 순서에 따라 리그 프로필 병합 전에 구조만 준비했다. `Locale`에 `es`를 추가하고, 언어 선택에는 일반/Steam/개발 빌드 모두 스페인어를 숨겼다. `es.json`은 빈 객체다. 스페인어 전체 번역·원어민 검수·메뉴/스토어 번역 완료를 뜻하지 않는다.

활성 메시지 언어는 `getDisplayLocale()`, 기존 세 언어의 저장된 이름/프로필 열은 `NameLocale`과 `getLocale()`로 구분한다. 후자는 es일 때 en을 돌려주므로 동결된 미국 상세판과 기존 이름 필드를 수정하지 않는다. 새 표시 코드는 실제 언어가 필요한 곳에서 `getDisplayLocale()`을 사용한다. 스페인어는 es → en → ko, 인명은 기존 영어 열로 대체한다. 금액은 es-419의 M/mil, ICU는 es-419를 사용한다. 세이브와 경기 규칙·난수는 그대로다.

## 오프라인 동적 언어 로딩

en/ja JSON 정적 import를 없애고 선택한 언어만 동적 import·해제·캐시한다. 기존 배포가 외부 파일을 읽지 않는 단일 HTML이므로, 언어 압축 데이터는 HTML 안에 들어 있고 필요한 때만 풀린다. 네트워크 청크를 따로 내려받는 구조라고 주장하지 않는다.

`scripts/locale-bundles.ts`는 이미 앱에 있는 한국어 키 순서에 맞춰 번역 값만 gzip으로 묶는다. `locale-loader.ts`는 브라우저의 `DecompressionStream`으로 복원하고, 실패한 로딩은 재시도할 수 있게 한다. 첫 화면은 선택한 카탈로그를 기다리고, 빠른 언어 전환에서는 마지막 선택만 적용한다. 같은 언어 재선택은 압축을 다시 풀지 않는다. 영어/일본어의 모든 원본 메시지가 복원 결과와 일치하는 회귀 검사도 추가했다.

| 일반 빌드 | C7 | ES0 |
|---|---:|---:|
| 단일 HTML kB | 10,684.84 | 9,303.79 |
| gzip kB | 3,199.69 | 2,975.20 |

오프라인 동작을 유지하면서 원본·gzip 크기 모두 감소했다. 실제 Chromium 실행에서는 한국어 시작 시 카탈로그 해제 0회, 영어/일본어 1회, 내부 스페인어 2회(영어 대체 포함)였다.

## 번역 도구

두 TSV는 앞 네 열(key/ko/en/ja)을 필수로, 다섯 번째 es를 선택으로 받는다. 빈 es 칸으로 기존 번역을 지우지 않으며, 같은 한국어 원문에 충돌하는 번역은 거부한다. Electron 메시지 파일과 저장 이름의 ko/en/ja 구조는 유지한다.

검사기는 언어 목록, `--only`, `--pending es`를 지원한다. npm의 기본 guard는 아직 번역 중인 es를 제외한다. 명시적인 `--only es`는 pending보다 우선하므로 스페인어 미번역을 숨기지 않는다. 스페인어의 자리표시자·one/other·여는 문장부호·용어집과 영어 대비 길이 경고를 준비했다. 용어의 `locales` 범위는 이후 ES1 전용 항목이 기존 영어/일본어 검사를 바꾸지 않게 한다.

## 검사

- `npx tsc --noEmit`: 통과.
- 빠른 확인: 10개 파일 56개 통과. KBO golden·projection·프로필·콘텐츠·중계·기존 번역·스페인어 구조 포함.
- `npm run i18n:sync`와 `npm run i18n:guard`: critical 0·major 0. es는 명시적으로 pending이며 번역 완료 판정이 아니다.
- `tests/browser/spanish-structure.mjs`: ko/en/ja/내부 es × 1440/390px, 8조합 통과. 언어 목록은 ko/en/ja만 표시, 내부 es일 때 선택 상자도 빈칸 없이 영어 대체를 표시한다. 요청 실패·스크립트 오류·가로 넘침 0. en → ja → en → ko 전환에서도 카탈로그를 재사용했다. 마지막 선택 상자 보완 뒤 타입·빠른 확인 56개와 이 화면 검사를 재실행했다.
- 실제 기록 중계: 같은 네 언어 × 1440/390px, 8조합 통과. 기존 C7 카메라·등번호·투구 비교·해제 확인 유지.
- 최종 Steam HTML 8,949.25kB(gzip 2,868.78kB). `npm run build:steam` 및 ko/en/ja 390px 실제 문자 중계 3조합 통과. manifest의 vendor 렌더러/외부 생성형 AI 모듈 0. 검사 후 일반 빌드를 다시 생성했다(`es0-steam-final-*`, `es0-ordinary-final-build.log`).
- 전체 `npx vitest run --maxWorkers=8`: 1,778 통과·기존 실패 2·skip 2, 파일 308 통과·기존 실패 2, 1,048.28초. 실패는 지정된 `native-catalog.test.ts`의 read 호출 횟수와 `desktop-save-integrity.test.ts`의 EACCES 구분뿐이다. 새 실패 0. 실행 중 선택 상자만 보완했으며 그 뒤 타입·빠른 검사와 실제 일반/Steam 화면을 재검증했다.
- SIM_VERSION `2.0.77`, KBO `9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30`. `src/draftroom`, `src/leagues/us`, KBO 이사회·golden fixture 변경 없음.

증거: `../audits/league-profile-step10-20261108/es0-*`. 재현 스크립트는 `tests/browser/spanish-structure.mjs`, 중계의 내부 es 검사는 `RELAY_LOCALES=ko,en,ja,es`로 실행한다.

API 참고: [동적 import](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import), [DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream). 실행 확인은 위 로컬 Chromium 결과를 기준으로 한다.
