# ES1 — 스페인어 용어집·문체 기준

2026-11-09 · `club-content` · ES0 `d320000` 다음 단위

## 변경

기존 `8a00d92`의 스페인어 용어 34개를 유지하고, `SPANISH-LOCALE-PLAN.md` 4장에서 빠진 홈런·2군·구단 독립·모기업·서번트 5개를 채워 총 39개로 맞췄다. 홀드에는 계획표의 HLD 약어도 추가했다. 새 다섯 항목은 `locales: ['es']`로 한정해 영어·일본어 검사 기준을 소급해서 바꾸지 않는다. 기존 34개 항목의 es 외 필드가 전부 동일함을 비교했다.

`docs/localization/ES-STYLE.md`는 중남미 중립(es-419), tú, 성별을 단정하지 않는 `{name}` 문장, ¿/¡, 숫자·날짜·M/mil 금액, ICU 복수형을 정리한다. KBO Futures / NPB liga de granja / 미국형 Triple-A 문맥을 구분하고, 저장 이름의 새 열을 만들지 않는다. 기존 문서에서 ES0에 가상 명칭을 번역한다고 적힌 부분은 실제 단계인 ES2로 바로잡았다.

ES0/ES1은 준비 단계다. `es.json`은 여전히 비어 있고 언어 선택에도 es가 없다. 전체 번역, 원어민 검수, 스페인어 전체 화면·Electron 메뉴·Steam 소개문은 ES2~ES5에 남는다. 이번에 수행했다고 표시하지 않는다. 사용자 지정 순서와 이 경계는 계획 문서에도 갱신했다.

## 검사

- 계획표의 39개 용어 모두 es 배열 존재. 기존 영어/일본어 등 34개 항목 보존, 새 항목 5개 es 전용, 빈 es 카탈로그 유지. `es1-glossary.json`.
- `npx tsc --noEmit`: 통과.
- 빠른 확인: 10개 파일 56개 통과, 28.48초. KBO golden·projection·프로필·콘텐츠·중계·기존 번역·스페인어 구조 포함.
- `npm run i18n:sync` 및 `npm run i18n:guard`: critical 0·major 0. es는 pending 상태다.
- 전체 `npx vitest run --maxWorkers=8`: 1,778 통과·기존 실패 2·skip 2, 파일 308 통과·기존 실패 2, 1,017.53초. 새 실패 0. 기존 실패는 지정된 `native-catalog.test.ts`의 read 호출 횟수와 `desktop-save-integrity.test.ts`의 EACCES 구분이다.
- 이 단위는 용어 자료·문서만 바꾼다. 게임 런타임·결과·난수·저장·글꼴·아이콘·번들에는 추가 변경이 없다. ES0의 실제 일반/Steam 화면·빌드 결과를 유지한다.
- SIM_VERSION `2.0.77`, KBO `9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30`. 동결된 Draft Room·미국 상세판·KBO 이사회 변경 없음.

증거: `../audits/league-profile-step10-20261108/es1-*`.

이 단위를 끝으로 사용자 지정 네 단계(C2a → C7 → ES0 → ES1)를 완료했다. main 병합·push 및 C0/C1 이후와 ES2 이후는 진행하지 않았다. 전체 작업 요약은 `CLUB-CONTENT-DISPLAY-FINAL.md`에 모았다.
