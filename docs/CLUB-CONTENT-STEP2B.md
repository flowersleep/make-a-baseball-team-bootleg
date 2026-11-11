# C2b 분석 장비와 측정 데이터

2026-11-11 · club-content · C1 완료 325ab7c 이후.

## 상태

C2b 진행 중. 구매·비용·기존 효과 연결 단위를 마쳤고 측정 데이터와 화면을 이어서 구현한다. 기능 플래그 false, SIM_VERSION 2.0.84, KBO golden 불변.

## 첫 단위

- 사무실의 분석 장비 탭: 9종, 같은 단계 동시 해금, 필요한 선행 장비·연도·분석원 안내. 겨울에 도입비를 한 번 내고 즉시 설치한다. 별도 공사 기간이나 협상 게임은 추가하지 않는다.
- 선택 저장 equipment와 검사, 중복 도입·선행 장비 누락·자금/연도/계절 제한. 없는 구형 저장은 장비 없음이며 기능 OFF에서는 새 칸을 만들지 않는다.
- 비용·유지비는 프로필 통화로 변환한다. KBO/NPB는 기존 시설 훈련 유지비, MLB는 C-month equipment-maintenance 원장과 실제 연말 보고에 연결했다. 구단주 지원은 늘리지 않는다.
- 카메라 신구종 +8%p는 캠퍼스와 합쳐 +15%p 한도. 스카우트 정확도는 기존 코치/시설 위에 더해 최대 1. 광학 장비 수비 위치 선정 +.03은 기존 분석 코치 fieldBonus에 더한다.
- 배트 센서의 표 값 1은 기존 스윙 교정 훈련의 컨택·선구안 성장 +1%p로 해석해, 새 프로그램 없이 기존 성장 한도 안에 더한다(게임용 계산 가정). 기존 성장 .29 보존.
- 운동 분석의 부상 신호는 후속 측정 화면에서 경고로만 연결한다. 부상 확률은 바꾸지 않는다.

## 첫 단위 검증

- npx tsc --noEmit 통과.
- 빠른 확인 8파일 36개 통과(26.14초): equipment-runtime, league-golden, golden-projection, league-profile, club-content, match-port, match-trace, campus-effects.
- i18n:sync와 guard 통과: critical 0 / major 0. ko/en/ja 신규 문구 30개, es는 C9 전 숨김.
- 동결 미국 상세판·Draft Room·KBO 이사회·SIM_VERSION/golden 변경 없음.
- C2b 전체 검사·크기·성능·화면 증거는 후속 단위 완료 후 추가한다.
