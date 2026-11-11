# NPB Story 표시 번역 검사 — 2026-11-07

## 범위와 근거

`../audits/league-profile-step6-20261107/npb-locales/npbs.json`의 en/ja 각각 266개 중 Story 소유 범위는 **147개**(제목 41, 본문 48, facts 상세 58)다. 일부는 이미 영어로 바뀐 조각과 한국어가 섞인 DOM 문자열이며 긴 본문은 200자로 잘려 있다. 그래서 DOM 조각을 새 기사로 만들지 않고, 해당 브라우저 저장 파일의 최근 기사 60개 원문 전체를 별도 표시 전용 fixture로 추출해 시험했다.

- 원본: `../audits/league-profile-step6-20261107/npb-browser-resume/first-team-day-1-kbo-expansion-npb-stage6-browser-2027.json.gz`
- 추출 fixture: `tests/fixtures/npb-story-source.json.gz` (실행/마이그레이션용 저장 파일이 아닌 최소 표시 자료)
- 147개 전수 분류: `../audits/league-profile-step6-20261107/story-147-classification.json`
- 60개 × en/ja 표시 결과: `../audits/league-profile-step6-20261107/story-rendered-sample.json`
- 최종 한국어 잔존 목록: `../audits/league-profile-step6-20261107/story-final-leftovers.json` (`[]`)

## 원인과 수정 경계

기존 `runtime.translateFor`는 저장 템플릿을 먼저 해석하고 가상명 표시를 나중에 한다. 일본형 가상 구단 약칭/경력은 첫 단계에서 알려진 이름으로 인식되지 않아 전체 문장 해석이 실패했다. `profile-story-identity.ts`는 완전한 등록 구단·학교·경력 필드만 먼저 표시하며, 사용자 이름의 일부를 일괄 치환하지 않는다. 공용 런타임과 KBO 자료는 변경하지 않았다.

`profile-story-text.ts`는 NPB 기사 표시 경계에서만 다음을 처리한다.

- 저장된 통계의 분수 이닝·OPS·WAR를 수치 그대로 표시한다.
- FA/귀국 기사 원문이 저장 facts로 재구성한 원본 템플릿과 **완전히 일치할 때만** 계약 기간·옵션·보류권 내용을 나누어 번역한다. 실제 연봉·성적을 다시 계산하지 않는다.
- 원작 writer의 원화 단어로 쓰인 일본형 저장 단위(1 = 10,000엔)를 엔으로 표시한다. 환율 환산이 아니다. 징계금은 이중 환산/기호 중복을 제거한다. 달러 금액은 이 경로로 환산하지 않는다.
- 명시적인 시리즈 MVP 기사 round만 일본형 최종 시리즈 명칭으로 표시한다.
- 명시적인 신인 상위 10명 예고 원문을 확인한 뒤 프로필 지명일 10/22를 표시한다. 저장 후보·순위·당시 8월 워크아웃 설명은 보존한다.
- 올스타의 양대 리그는 실제 프로필의 중앙/태평양 배치 명칭을 표시한다. 선수 48명과 별표 24개를 보존한다.
- v1의 이사회 의결/귀국 보류권 기사는 **저장된 과거 기록** 표시를 붙이고 당시 투표수·선수 이동·금액·권리 설명을 보존한다. 현재 규정으로 과거 사건을 다시 쓰지 않는다.

`Story.tsx`는 제목·본문·인용뿐 아니라 접힌 상세까지 투영 결과를 사용한다. `AllStar.tsx`의 표시용 SIDE_LABEL도 같은 프로필 helper를 사용한다. 새 규칙·일정 계산·난수·저장 필드 변경은 없다.

## 147개 분류

| 유형 | 조각 수 |
|---|---:|
| season_statistics | 20 |
| amateur_biography | 10 |
| club_record | 2 |
| allstar_roster | 26 |
| fa_contract | 20 |
| historic_return_rights | 8 |
| other_sport_retirement | 4 |
| trade | 9 |
| staff | 22 |
| series_award | 10 |
| career_injury | 1 |
| off_field_discipline | 1 |
| ejection_fine | 8 |
| historic_board | 1 |
| season_mvp | 1 |
| viral_otter | 1 |
| rookie_preview | 1 |
| record_feat | 1 |
| allstar_game | 1 |

## 검증

`tests/npb-story.test.ts`의 7개 검사는 전체 60개 기사 en/ja 한국어 잔존, canonical state 불변, 표시 중 무난수, 정확한 엔 금액, 계약 기간/옵션, 1/3·2/3 이닝, 음수 WAR, 역사 기록, 올스타 선수 보존, 실제 지명일, 미확인 사용자 문구와 KBO 참조 불변을 검사한다. 전체 60개를 이용해 한국어가 없어졌어도 FA의 ‘잔류’를 인명으로 오인하거나 기간 단위를 누락한 경우를 추가로 발견·수정했다.

검증 로그는 `catalog-story-final-tsc.log`, `catalog-story-final-quick.log`, `catalog-story-final-i18n.log`다. 빠른 검사에는 기존 KBO golden을 포함한다. 브라우저 최종 화면·빌드·전체 검사·커밋은 root 담당이며 이 단위에서는 실행하지 않았다.

## 남기는 기록

이 자료는 기존 v1 브라우저 저장 파일의 과거 기사다. 실제 v2 새 진행의 코어 수정 여부를 이 fixture가 입증하지 않는다. 예를 들어 과거 호주/미야자키 파견 기사에 남아 있는 실명 단체나 과거 한국형 행정 문장은 표시 번역 과정에서 사실을 임의 변경하지 않았다. 현재 프로필 규정과의 차이는 역사 기록으로 평가해야 한다.

표시 fixture SHA-256: `bdc24037ef1ffd92aa52960b065f337e2e61cef24b4549a807b63545ca0faf1b`
