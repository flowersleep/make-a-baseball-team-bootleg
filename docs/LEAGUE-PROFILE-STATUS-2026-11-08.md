# 리그 프로필 작업 현황

기준: 2026-11-08 · 브랜치 `league-profile` · 9단계 완료, 10단계 진행 중.

사용자의 최신 방향에 따라 KBO의 공통 화면과 진행에 MLB 규칙을 연결한다. 별도 정밀 세무·행정 관리 화면은 늘리지 않는다. 현재 추가로 답할 질문은 없다.

| 범위 | 확인한 결과 |
|---|---|
| 0~7단계 | 공통 프로필·일본형 진행·공용 화면·저장·중계 완료. STEP3~STEP7 참조 |
| 8단계 | MLB 32구단·162경기·AAA·계약·현금·급여·선수 공급·확장 지명 및 이사회 B0~B6 완료 |
| 실제 5시즌 | 새 경력 생성부터 2027~2031 완주, 메이저 매년 2,592경기·AAA 2,400경기, 저장 재정 대조 오류 0 |
| 이사회 다년 | NPB·MLB 각각 3시드×5시즌 완주. NPB 14/20안건, MLB 13/16안건 통과. 연간 지명 수·음수 가용액은 LEAGUE-BOARD-B6.md |
| 전체 테스트 | 2,413 통과 / 기존 실패 2 / 건너뜀 3. 기존 실패는 native-catalog와 desktop-save-integrity 각 1건 |
| 성능 | 실제 창단 저장 3회 중앙값: 경기당 KBO 대비 1.26090배, 최악 하루 137.220ms. 전체 저장 해시 3회 동일 |
| 보호 경계 | KBO golden 9865d66f…·SIM_VERSION 2.0.77 유지. Draft Room·기존 미국 상세판·KBO 이사회 변경 없음 |

공용 시나리오 6종을 세 리그에서 검증했다. 다음 순서는 10단계 밸런스 → 11단계 최종 패키지·실제 화면·저장 검증이다. 완료 뒤 별도 club-content 브랜치에서 요청된 C2a·C7·ES0·ES1 범위를 마무리한다. 중간 단계 완료를 전체 완료로 보고하지 않는다. main 병합과 push는 하지 않았다.

검증 원자료는 `../audits/league-profile-step8-20261107/step8-final-full.log`, `shared-port-perf-release-perf-summary.json`, `shared-port-release-perf-cpu-summary.json`에 있다. 세부 변경·보완 경계는 [STEP8](LEAGUE-PROFILE-STEP8.md), [이사회 B6](LEAGUE-BOARD-B6.md), [현재 STEP9](LEAGUE-PROFILE-STEP9.md)를 따른다.
