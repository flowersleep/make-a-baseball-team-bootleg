# 단장 커리어·시나리오·벤토 UI 수정본

2026-11-12 · club-content · SIM_VERSION 2.0.84-club.1 · 저장 프로필 v6 유지

## 이번에 바뀐 부분

1. **관전은 시작 화면의 일반 선택지다.** 클릭만으로 리그를 만들거나 화면을 바꾸지 않는다. `새 구단 창단 / 기존 구단 맡기 / 도전 시나리오 / 리그 관전`을 같은 카드에서 선택하고 별도 시작 버튼으로 확정한다. 관전 중에도 같은 앱 안에서 구단을 골라 단장으로 부임할 수 있다.
2. **Claude 원안의 새 시나리오 18종을 게임에 연결했다.** 앞선 결과물에는 목록·규칙 함수·번역만 있고 시작 UI와 실제 진행 연결이 빠져 있었다. 원안의 시작 방식, 보정, 사건, 메달을 연결하고 기존 15종은 보존했다. S0~S6 관련 누락과 승인한 여섯 A안은 STEP0~6에 구분했다.
3. **시작 화면과 공통 운영 화면을 벤토 카드로 정리했다.** 역할→시나리오/구단→요약→실행 순서, 선택한 시나리오의 이야기·목표, 읽기 쉬운 간격, 좁은 화면의 세로 배치, 키보드 이동을 적용했다. 기존 글꼴 체계·구단 색상·Tossface를 유지했다. 운영 화면에는 같은 카드·간격·탭·사이드바 스타일을 적용했다.
4. **부분 수정이 가능하게 분리했다.** UI 선택, 부임, 보정, 메달, 사건, 합병 분배, 확장 조직, 편성, 국제 후보 공급을 별도 모듈로 나눴다. 새 커리어 기록은 선택 항목이며 기존 저장에 없으면 기존 경로다.

## 시나리오

| 구분 | 추가한 시나리오 |
|---|---|
| 공용 4 | 자유 부임, 재건, 왕조, 작은 시장 |
| 한국형 2 | 부산 구단, 모기업 지원 없는 구단 |
| 일본형 6 | 2004 재편, 북쪽 이전, 육성, 두 스타 포스팅, 관서 팬 압박, 1965 왕조 |
| 미국형 6 | 34팀 확장, 몬트리올, 2002 머니볼, 재건 과정, 시카고 저주, 1957 서부 이전 |

화면에는 기존 시나리오와 합쳐 한국형 21개, 일본형 16개, 미국형 16개가 표시된다. 역사 주제와 가상 생성 경력을 구분하며 실제 과거 선수 명단을 새로 만들지 않았다. 세부 게임용 가정은 RULES와 STEP4/5에 있다.

## 검증한 플레이 경로

| 경로 | 정규 / 2군·AAA 경기 | 결과 |
|---|---:|---|
| 한국형 기존 구단 부임 | 720 / 637 | 2026 시즌·겨울 완료, 2027 진입 |
| 일본형 기존 구단 부임 | 858 / 840 | 2024 시즌·겨울 완료, 2025 진입 |
| 미국형 기존 구단 부임 | 2,430 / 2,250 | 2026 시즌·겨울 완료, 2027 진입 |
| 일본형 합병·70명 분배 | 858 / 840 | 12구단으로 2004 시즌·겨울 완료 |
| 미국형 창단·확장35명 | 2,754 / 2,550 | 34구단으로 2027 시즌·겨울 완료 |

모든 경로에서 전체 저장을 직렬화하고 다시 읽었다. 실제 Windows 패키지도 관전→단장 부임→수동 저장→재실행→UI 불러오기, 동일 구단·창 1개를 확인했다. 사용자 저장은 건드리지 않았다.

TypeScript와 번역 guard 통과(critical/major 0). 4언어×3리그 시작 화면, 1440/390px 넘침 0·JavaScript 오류 0, 키보드 이동과 로딩/오류/빈 후보 상태 확인. 시작 화면 axe 접근성 검사 위반 0. 테스트 세부 결과와 수정한 오래된 테스트 기대값 두 건은 STEP6에 있다.

기존 golden은 모두 그대로다:

- KBO: `2bb820727c80e8c6013f01fd359a603c3f97c397e89f6f459ab170fbac3335b0`
- NPB: `1b01c5af45c7b95f6f3c61eb9b1ede817937efa3456dc2ae095e9f5ffb2b1fd0`
- MLB: `ce2703a1166bc23d2bb8c765e1cf517a4daec4e89419f58680b94f9b88008c4a`

이 해시는 사용자가 이전에 승인한 2.0.84 전체 갱신 이후 기준이다. 과거 문서의 9865d66f 기준으로 되돌리지 않았다. 이번에는 SIM_VERSION, 기존 시나리오, Draft Room, 구 미국 상세판을 바꾸지 않았다.

반복 검사를 줄이라는 요청에 따라 전체 suite와 모든 시나리오의 3시드×10시즌 검사를 반복하지 않았다. **전 시나리오 장기 메달 분포·34팀 별도 성능 한도까지 검증한 것은 아니다.** 스페인어는 기존처럼 원어민 미검수 베타다. Steam 심사나 스토어 업로드는 이번 로컬 수정본의 범위가 아니다.

## 수정할 곳

| 부분 | 모듈 |
|---|---|
| 제목·이야기·목표·보정 정의 | src/content/scenarios/catalog.ts, rules.ts |
| 시작 화면·카드·부임 설정 | src/ui/setup/CareerSetup.tsx, ChoiceGrid.tsx, CareerPreferences.tsx |
| 관전 중 부임 | src/ui/setup/ObserverAppointment.tsx |
| 공통 외형 | src/ui/bento.css |
| 구단 인수·커리어 기록 | src/league/takeover.ts, src/content/scenarios/state.ts |
| 재정·관중·신뢰·육성 제한 | src/league/league-scenario-effects.ts |
| 메달 | src/league/league-scenario-medals.ts |
| 이전·왕조·포스팅 | src/league/league-scenario-events.ts |
| 합병 분배 | src/league/league-scenario-merger.ts |
| 미국형 추가 AI·34팀 편성 | src/league/league-scenario-expansion.ts, src/rules/profiles/mlb-career-alignment.ts |
| 도시·이동·국제 후보 | src/club/career-cities.ts, src/league/league-scenario-travel.ts, career-international-supply.ts |
| 번역·편집 가능한 가상 이름 | src/i18n/content-messages.tsv, src/presentation/fictional-catalog.json |

## 실행·저장

배포 ZIP: `C:/Users/ywoo0/Downloads/Baseball-Team-2.0.84-club.1-Career-Steam.zip`

압축을 **새 폴더에 전부 풀고** `BaseballTeam.exe`를 실행한다. 실행 파일만 따로 이동하지 않는다. 저장은 게임 안의 저장/불러오기 UI를 쓰며 파일은 게임 옆 `saves` 폴더에 보관된다. 기존 플레이를 옮기려면 앱을 닫은 상태에서 기존 `saves` 폴더를 새 게임 폴더에 복사한다. 예전 게임과 저장은 자동 삭제하거나 덮어쓰지 않았다.

시나리오 효과는 새 커리어를 시작할 때 적용한다. 기존 진행에 새 시나리오를 강제로 붙이지 않는다. 실행 폴더는 `work/Baseball-Team-2.0.84-club.1-Career`, 검증 증거는 `work/audits/career-ui-20261112`. 배포 SHA-256·파일 수·최종 커밋은 같은 감사 폴더의 `delivery.json`과 다운로드 폴더의 ZIP.sha256에 기록한다. main 병합·push는 하지 않았다.
