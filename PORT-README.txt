KBO 신구단 × 카스페나 로컬 이식 프로젝트

적용 범위
- 구단 창단, 선수 생성, 구단 운영, 일정, 규칙, 경기 결과, 보유 구종: make-a-baseball-team 원본 시스템.
- 구장/투영/타구 시각화: 제공된 카스페나 렌더러 하위 모듈.
- 중계 화면, 배합표, 재생 제어: 왼쪽 데이터에 맞춘 독립 Preact 모듈.
- 저장: EXE 옆 saves 폴더. Steam판은 게임 안의 이름별 저장·불러오기 UI와 자동 저장·백업을 사용합니다.
- 본문 글꼴: Pretendard. 일본어는 같은 공식 계열의 Pretendard JP. 아이콘: Tossface.

실행
1. 실행 패키지 폴더 안의 BaseballTeam.exe를 실행합니다.
2. saves 폴더는 실행 시 자동 생성됩니다. 게임을 옮길 때 폴더 전체를 함께 옮깁니다.
3. 게임의 저장·불러오기 버튼에서 저장 이름과 목록을 사용합니다. Steam판에는 파일 선택 방식의 가져오기 UI가 없습니다.
4. 경기 → 기록지 · 중계 → 문자중계에서 새 경기 연출을 확인합니다.
5. F11 또는 Alt+Enter로 전체화면을 전환합니다.

저장
- auto.mbtsave: 현재 자동 저장.
- auto-1/2/3.mbtsave: 원본 정책에 따른 순환 백업.
- auto-damaged.mbtsave: 검사에서 손상으로 판정되어 격리한 원본.
- .runtime: 화면 설정 등 Electron 사용자 환경.
- 내부 파일은 SHA-256 검사값과 gzip 데이터를 담습니다. 게임 저장 스키마는 원본 JSON 그대로입니다.
- 종료할 때 진행 중인 계산과 저장이 완료될 때까지 기다립니다.
- 저장에 실패하면 창을 유지하고 오류를 표시합니다. 조용히 메모리 저장으로 바꾸지 않습니다.

부분 수정 위치
src/league/engine/       경기 계산, 선택된 수비/주루 사실의 기록
src/league/pitchfeed.ts  원본 타석 결과를 바탕으로 한 투구 중계 재구성
src/match/              중계 연결, 화면, 배합표, 재생 제어
src/match/vendor/       카스페나에서 가져온 렌더링 코드만 분리
src/presentation/       글꼴, 아이콘 컴포넌트와 매핑
public/assets/fonts/    공식 글꼴 파일, 사용 고지, SHA-256 출처
src/save/               원본 저장 형식·검사·호환·백업 + 네이티브 어댑터
src/desktop/            화면 측 종료/저장 연결
desktop/                Electron 창, 로컬 프로토콜, IPC, 실제 파일 저장
tests/desktop/          실제 제공 EXE를 실행하는 검증
scripts/package-desktop.py 실행 폴더 패키징

빌드 (Node.js와 Python 필요)
  npm ci --ignore-scripts --no-audit --no-fund
  npm run typecheck
  npm run build
  python scripts/package-desktop.py --runtime <원본 카스페나 또는 이전 이식판 실행 폴더> --out <새 실행 폴더>

중계 데이터 범위
투구별 구종/구속/위치는 원래 왼쪽 게임이 타석 결과 뒤에 재구성하던 표시 데이터입니다.
이 이식에서 카스페나 투구 엔진이나 별도 확률 계산을 실행하지 않습니다.
신규 수비/주루 기록은 엔진이 실제 선택한 선수와 베이스 전이를 저장합니다.
구장 위 보간 이동은 기록된 출발/도착을 보여 주는 연출이며 물리 추적 데이터가 아닙니다.
이동 기록이 없는 과거 경기에는 해당 선수 경로를 소급해서 만들어 넣지 않습니다.
새 중계 화면의 추가 문구는 한국어 기준입니다.

원본 및 출처
제공된 두 ZIP은 수정하지 않았습니다. 이 프로젝트는 별도 작업 복사본입니다.
카스페나 코드 범위와 변경 내용은 src/match/VENDOR_NOTES.txt를 참고합니다.
실행 파일 자체는 제공된 Electron 런타임을 재사용하므로 Windows 파일 속성의 원래 제품 정보가 남아 있습니다.
원본 문서, 런타임 고지, 글꼴 사용 고지는 각각 보존되어 있습니다.
