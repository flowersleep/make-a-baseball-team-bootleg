야구 신생팀 시뮬레이터 — Steam 로컬 검증판 (한국형)

현재 소스의 한국형 시뮬레이션 기준은 2.0.55입니다.
미국형 추가 작업의 구현 범위·미완료 항목은 US-INTEGRATION-STATUS.txt를 확인하세요.

실행과 저장
- BaseballTeam.exe를 실행합니다. 게임 폴더 전체를 쓰기 가능한 위치에 둡니다.
- 화면 아래 저장 / 불러오기 또는 설정 → 저장에서 저장 창을 엽니다.
- 이름을 입력해 새로 저장하거나, 기존 저장을 선택하고 확인해 덮어씁니다.
- 목록에서 직접 저장한 게임과 자동 저장·백업을 불러옵니다. 현재 진행은 불러오기 전 백업으로 보관합니다.
- 사용자가 JSON 파일을 선택할 필요가 없습니다. EXE 옆 saves에서 실제 파일을 관리합니다.
- 저장에 실패하면 오류를 표시하고 창을 유지합니다. 원인을 해결한 뒤 같은 화면에서 재시도할 수 있습니다.
- F11 / Alt+Enter: 전체화면 전환.

명칭 편집
- 설정 → 구단 이름 → 리그·구단 표시 명칭에서 바꿉니다.
- 국내 10개 구단의 이름·약칭·모기업·구장, 해외 44개 구단, 리그·국제대회의 가상 기본명을 편집할 수 있습니다.
- 국내 기본명은 원작의 가상명칭입니다. 과거 구단명도 연결된 현재 가상명칭으로 통일합니다.
- 명칭 변경은 경기 규칙·선수 능력·일정·기록을 바꾸지 않습니다.
- 표시 명칭과 화면 설정은 saves/.runtime에, 진행 상황과 창단 시 정한 구단 이름은 각 .mbtsave에 보관됩니다.
- 게임 전체를 이동하면 표시 설정도 함께 이동합니다.

Steam 준비판 구성
- 구단 운영·선수 생성·규칙·경기 결과·보유 구종: make-a-baseball-team 시스템.
- 구장/투영/타구 시각화: 제공된 카스페나 렌더링 모듈을 독립 중계 화면에 연결.
- 새 경기부터 실제 수비 배치와 주자별 베이스 전이를 기록. 과거 저장에 없는 기록은 소급 생성하지 않음.
- 투구별 구종·구속·위치는 원작의 타석 결과 기반 재구성 중계. 이동 지점 사이의 보간은 화면 연출.
- 생성형 AI 기사·외부 공급자 코드·API 키 입력/접근은 Steam 빌드에서 제외. 기본 템플릿 뉴스와 CPU 구단 판단은 유지.
- Pretendard/공식 Pretendard JP 및 Tossface만 사용. 실행 아이콘도 공식 Tossface 야구공 글리프.
- Electron 44.9.3 공식 Windows x64 런타임 사용. 현재 제목은 정식 상점명 확정 전 설명형 임시 명칭.
- 로컬 검증판이며 Steam 업로드·심사·상점 설정을 완료했다는 뜻은 아닙니다.

저장 파일
manual-<고유번호>.mbtsave: 이름 있는 직접 저장. 표시 이름은 진행 상황과 같은 파일에 원자적으로 기록.
auto.mbtsave: 자동 저장.
auto-1/2/3.mbtsave: 순환 백업.
auto-before-restore.mbtsave: 불러오기 전 진행.
auto-damaged.mbtsave: 손상 판정으로 격리한 원본.
.runtime: 화면·표시 명칭 등 앱 환경. Steam Cloud에 포함할 세이브가 아닙니다.
SHA-256 검사값과 gzip으로 원본 JSON 스키마를 감싸며, 기존 검사·버전 호환을 유지합니다.
종료 시 진행 중인 계산과 저장이 끝날 때까지 기다립니다.

부분 수정 위치
src/league/engine/ — 경기 계산·실제 수비/주루 기록
src/league/pitchfeed.ts — 원작 결과 기반 투구 중계 재구성
src/match/ — 중계 연결·화면·배합표·재생 제어
src/match/vendor/ — 카스페나 렌더러. VENDOR_NOTES.txt에 유래 기록
src/save/slots.ts — 저장 이름·목록·덮어쓰기·불러오기
src/ui/SaveSlots.tsx 및 save-slots.css — 저장 창 UI
src/presentation/fictional-catalog.json — 기본 명칭·원본 표시 매핑
src/presentation/fictional-labels.ts — 표시 변환·사용자 설정
src/ui/FictionalNames.tsx — 명칭 편집 UI
src/core/distribution.ts 및 src/story/disabled/ — Steam 기능 구성
scripts/steam-distribution.ts — AI 모듈 제외·빌드 검사
src/desktop/ 및 desktop/ — 창·IPC·파일 저장·종료 대기
public/assets/fonts/ — 공식 폰트·라이선스·출처
public/assets/app/ — Tossface 실행 아이콘·출처
public/legal/ — JS 의존성 저작권·라이선스 전문
tests/desktop/ — 실제 EXE 검증

빌드 (Node.js, Python 필요)
  npm ci --ignore-scripts --no-audit --no-fund
  npm run typecheck
  npm run build:steam
  python scripts/package-desktop.py --runtime <공식 Electron 44.9.3 Windows x64 폴더> --out <새 실행 폴더>
일반 npm run build는 원본 브라우저 호환 구성입니다. Steam 패키징은 AI 제외 manifest가 없으면 중단됩니다.
공식 런타임: https://github.com/electron/electron/releases/download/v44.9.3/electron-v44.9.3-win32-x64.zip
ZIP SHA-256: 41a1ffa0541cb0f2c9b9fe920dd2cef1793ad0ea2ada1a9582958880f4d1b23c
실행 파일 메타데이터/아이콘:
  node scripts/brand-executable.mjs <출력폴더/BaseballTeam.exe> <rcedit 5.0.2의 lib/index.js 경로>
rcedit는 빌드 도구이며 게임 배포본에는 포함되지 않습니다. 아이콘 재생성은 scripts/build-app-icon.mjs를 사용합니다.

권리·검증
두 원작 권리는 사용자 보유로 확인했습니다. 원본 ZIP과 이전 출력 폴더는 보존했습니다.
제3자 고지는 resources/app/renderer/legal 및 fonts 폴더, 런타임 고지는 실행 폴더에 포함됩니다.
현재 결과와 남은 Steam 절차: 출력 폴더의 Steam-점검결과.txt 및 Verification-Steam.
PORT-README.txt는 첫 이식판의 이전 기록입니다. 이번 Steam 준비판은 이 파일을 기준으로 사용합니다.
