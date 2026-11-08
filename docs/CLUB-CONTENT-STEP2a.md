# C2a — 서번트 무료 화면 확인·보완

2026-11-09 · `club-content` · 시작 커밋 `0a3fdaa`

## 범위와 변경

사용자의 지정 순서(C2a → C7 → ES0 → ES1)에 따라 리그 프로필을 병합하지 않은 별도 브랜치에서 진행했다. `CLUB-CONTENT-HANDOFF.md` 3장·3.5장과 4.0장의 선행 구현을 기준으로 삼았다.

앞선 `948a5d1`의 무료 차트와 원본 계산을 유지했다. 릴리스·익스텐션 카드에 선수와 리그 평균을 같은 축으로 비교하는 SVG를 더했다. 원본 선수 능력·투구 기록·경기 결과·난수·세이브는 바꾸지 않았다.

| 무료 화면 | 이번 마감 상태 |
|---|---|
| 무브먼트 | 기존 구종별 점과 동일 투구 손 리그 평균 표시 확인 |
| 릴리스 포인트·익스텐션 | 기존 수치 + 선수/리그 평균 비교 그림. 익스텐션 별도 목록 항목도 이 카드로 함께 표시 |
| 구속 분포 | 기존 구종 평균 중심의 설명용 분포, 실제 개별 투구 표본이라고 표시하지 않음 |
| 타구 유형 | 저장된 타구 합계와 리그 평균 |
| 기대 대 실제 | 저장된 시즌의 wOBA/xwOBA |
| 최근 경기 | 원본이 저장한 최근 10경기의 wOBA·이동값 |
| 리더보드 | 기존 규정 표본과 선수 평가 항목 |
| 볼카운트별 결과 | 집계 미보관 안내. 인계서 4.0장대로 `count.totals` 기록을 추가하는 C2b에 연결 예정 |
| 구종×카운트 득점 가치 | 같은 집계 미보관 안내. 재구성 중계로 통계를 만들지 않음 |

따라서 **9개 화면 중 7개는 데이터 차트, 2개는 명시된 데이터 대기 상태**다. 모든 차트에 실제 통계가 채워졌다고 주장하지 않는다. 기존 무료 값에 장비 조건이나 추가 비용을 넣지 않았다.

## 문구와 화면

새 설명 2개를 `content-messages.tsv`의 ko/en/ja에 넣고 동기화했다. `npm run i18n:guard`: critical 0·major 0. CF에서 이미 채택한 글꼴 토큰을 그대로 사용했다. 새 아이콘·글꼴·외부 에셋 없음.

`node tests/browser/content-savant.mjs <출력 폴더>`는 실제 저장 불러오기→우리 구단→선수→기록→분석을 조작한다. ko/en/ja × 새/기존 UI × 투수/타자 × 1440/390px의 **24조합**, 스크롤하며 **252장** 촬영. 페이지 오류·페이지 가로 넘침 0. 이전 저장(1.4.0)의 데이터 없음 상태를 먼저 확인하고 최종 화면은 2.0.76 저장으로 재검사했다. 스크롤 상자의 긴 자식 전체를 캡처하면 뒤쪽 페이지가 섞여 보이므로, 최종 스냅샷은 각 제목을 실제 화면 상단으로 이동한 뒤 촬영한다.

최종 증거: `../audits/league-profile-step10-20261108/content-c2a-ui-final/report.json` 및 같은 폴더의 이미지. `en-new-pitcher-390-view-7.png`는 릴리스 그림·수치·영어 설명, `ja-legacy-batter-390-view-5.png`는 일본어 타구 차트다. 앞선 잘못된 캡처 범위의 이미지는 최종 화면 증거로 사용하지 않는다.

## 검사와 고정 값

- `npx tsc --noEmit`: 통과.
- KBO golden·projection·프로필·club-content·savant-extra·match-port·match-trace: **32개 통과**(31 + projection 1).
- `npm run build`: 통과. 단일 HTML 10,607.29kB, 이전 10,604.39kB. 문구와 SVG 표시 코드 증가다.
- 결과 경로(`src/league`, `src/rules`, `src/draftroom`, `src/leagues/us`) 변경 없음. `scripts/perf.ts content-display-check 3`의 변경 전 측정 3회를 보존했으며 이후 표시 단계의 최종 비교에 사용한다.
- SIM_VERSION `2.0.77`, KBO `9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30` 유지.
- 전체 `npx vitest run --maxWorkers=6`: 1,766 통과·기존 실패 2·skip 2, 308개 파일, 1,030.62초. 실패는 지정된 `native-catalog.test.ts`와 `desktop-save-integrity.test.ts`뿐이다. main 병합·push 없음.

로그 기준: `../audits/league-profile-step10-20261108/content-c2a-*`.
