# 7단계 — 일본형 구장·기상·3D 중계

2026-11-07. 기준 커밋 `6d2af98d0908cfab4f472219c88fd867e4817fd1`에서 이어 **7단계의 공용·NPB 범위를 완료했다.** MLB 실제 구장·플레이 연결은 8단계 프로필과 함께 검증한다. `main` 병합·push·외부 배포는 하지 않았다.

증거의 기준 경로 `B`는 `work/audits/league-profile-step7-20261107`이다. 아래 상대 링크는 이 문서 위치를 기준으로 한다.

## 1. 변경 경계

| 영역 | 프로필·표시 경계 | 보존한 것과 제한 |
| --- | --- | --- |
| 구장 | NPB 12개 공개 참조 형상과 신생 2개 중립 형상, 사용자 편집 우선 | 실제 명칭·로고를 게임 자산으로 추가하지 않는다. 미확인 각도·중간 거리·높이는 게임 근사로 구분한다. MLB 32개 구장은 8단계 프로필과 함께 연결한다 |
| 기상 | 필수 `weather` 정책 또는 명시적 `null`, NPB 월·지역 값과 돔 예외 | KBO 상수·열거 순서·RNG 호출 순서를 보존한다. 돔은 날씨 난수를 뽑기 전에 제외하고 지붕은 그리지 않는다 |
| 피해·표시 | 만 엔 원장, 5,000~15,000 저장 단위 복구비, ko/en/ja 안내 | 환율로 다시 계산하지 않는다. 피해액·확률은 공식 통계로 계산한 실제 손실액이 아닌 게임 가정이다 |
| 중계 사실 | 저장된 box·점수·PBP·trace로 종료, 배치 주자, 시리즈 시작 승수, DH 없는 투수 타석을 표시 | 불충분한 기록은 단정하지 않는다. 점수·선수·이동 경로·투구 판정을 새로 만들지 않는다. KBO pitchFeed 호출 경로는 그대로다 |
| 시범경기 | 따로 저장된 실제 NPB 시범 box를 해당 표시 호출에만 제공 | 저장 위치·원본 로그를 옮기거나 정규경기라고 집계하지 않는다 |
| 렌더러 | 구장 JPEG·WebGL/2D 텍스처 해제 API, 리그 식별 세대와 view 참조 수 | 마지막 FieldStage가 닫히거나 리그가 바뀔 때 비운다. 늦게 도착한 이전 세대 cleanup은 새 캐시를 비우지 않는다 |
| 자원 해제 | 임시 canvas/context, 지원 여부 검사·실패 렌더의 finally 정리 | JPEG를 복사한 뒤 임시 canvas를 해제한다. 드라이버 VRAM이 즉시 반환된다는 보장은 하지 않는다 |
| 저장 이전 | `npb-2026-v2 → v3`, 기존 `v1 → v2 → v3` 체인 | v2→v3는 버전만 변경한다. 완료 경기·선수·계약·사용자 구장 편집을 보존한다. v1의 기존 거절 경계는 유지한다 |

공식 수치와 가정은 [구장·기상 상세](NPB-PARK-WEATHER-NOTES.md), [RULES](RULES.md)에 분리했다. 벤더 변경은 `src/match/VENDOR_NOTES.txt`에 기록했다. 첫 37파일 적용과 후속 문서 적용의 전후 SHA는 `B/application-receipt.json`, `B/docs-application-receipt.json`에 있다.

## 2. 검사 단위

| 단위 | 결과 | 증거 |
| --- | --- | --- |
| 첫 적용 타입·빠른 검사 | tsc 종료 0, 17파일 89검사 통과, 28.09초 | `unit1-tsc.*`, `unit1-quick.*` |
| 필수 빠른 목록 보강 | tsc 종료 0, 20파일 104검사 통과, 28.07초 | `final-tsc.*`, `final-quick.*` |
| NPB v3 생성·완주·golden | 3파일 4검사 통과, 361.50초. 즉시/준비년 참가, 두 시즌, 반복 결정성 포함 | `npb-v3-complete.*` |
| 투구 수 표시 보정 | tsc 종료 0, 4파일 31검사 통과, 3.09초 | `pitch-label-tsc.log`, `pitch-label-quick.log`, `relay-ui-pitch-label-final-summary.json` |
| 커밋 전 최종 확인 | tsc 종료 0, 20파일 108검사 통과, 28.04초 | `commit-tsc.*`, `commit-quick.*` |
| 빌드·번역 | NPB 웹 빌드 성공, i18n critical 0·major 0 | `pitch-label-build.log`, 위 최종 집계. 기존 minor/info는 정적 경고로 남는다 |
| 보호 경계 | 271파일이 `main` 기준과 동일, 변경 0 | `final-protected-files.json` |
| 전체 검사 | 326파일 중 324통과·기존 실패 2. 1,888검사 통과·기존 실패 2·건너뜀 2, 736.50초. 6단계보다 52개 통과 증가, 새 실패 0 | `stage-final-full.log`, 종료 1은 알려진 두 실패 때문 |

두 실패는 기준선과 같은 `desktop-save-integrity.test.ts`의 `leaves disk I/O errors distinguishable from damaged-save errors`(EACCES 대신 expected read error)와 `native-catalog.test.ts`의 `lists current native slots without reading their full payload…`(read 1회 기대/0회)다. 이 파일이나 허용 실패 범위를 바꾸지 않았다.

실제 화면에서 영어 `0Koo`/`Koo`가 보이는 문제를 발견했다. 일반 번역기가 투구 단위 ‘구’를 성씨로 처리한 것이 원인이었다. NPB에 명시적인 `0 pitches / 1 pitch / 2 pitches`, 순번 헤더와 ko/ja 대응을 넣었다. PitchSequence의 선택 라벨 prop은 NPB에만 전달하며 KBO의 기존 VNode·문구 경로를 유지한다. 이 보정은 경기 결과나 난수에 영향을 주지 않는다.

## 3. 실제 플레이와 UI 증거

- v2 이전 픽스처는 전체 정규경기 0, 전체 시범 7경기 중 사용자 1경기다. SHA `a07b7281b30398a281edd7c57a595474bdd469077c58ba36e41feaf5f59cc662`. 마이그레이션 검사는 이 실제 파일의 상태 보존을 비교한다.
- 공개 UI에서 v2 저장을 불러오고 v3로 진행해 2027-03-27 정규경기 `2027-0004`를 완료했다. 사용자 정규 1경기·시범 10경기, 전체 정규 6경기·시범 70경기다. 내보내기→재불러오기 후 상태가 같고 입력 큐·pageerror는 0이다.
- 해당 실제 저장 SHA는 `504e8da179b56b0a3061d927db5511d8a969267ac35e4a8b6e416f5022b3b24f`, 크기는 4,514,272 bytes다. 실제 진행 빌드는 `9f06db3870f998de2bc25c34d5bb6d7343f91ca44229e402a6645087ab3a3a44`였다. 이후 변경은 투구 수 표시이며, 아래 최종 빌드로 UI를 다시 검사했다. 빌드별 증거를 하나로 섞지 않는다.
- 최종 빌드에서 실제 경기 1개와 합성 관측 픽스처 4개 × ko/en/ja × 1280/390, 30조건·60PNG를 검사했다. 합성 기록은 주자 1·2·3루 배치, 저장된 시작 승수, 무승부·불충분한 증거 등 표시 경계용이며 실제 시즌 결과로 집계하지 않는다.
- 모바일 실제 경기의 상·하단 viewport 3조건·6PNG를 보충했다. 최종 33조건에서 가로 넘침·검사 실패·pageerror 0, Pretendard/Pretendard JP 로드 확인. 마지막 modal 종료 후 캐시 3종 entries 0과 field canvas 0, 브라우저 종료를 확인했다.
- 실제 App 검사는 마지막 modal 닫기 경계다. 동일 mount의 리그 식별 변경·여러 view·늦은 cleanup은 순수 lifecycle 테스트로 검증했으며 실제 App에서 여러 중계창을 동시에 열었다는 뜻이 아니다.

원본 보고서: [최종 중계 UI 감사](../../audits/league-profile-step7-20261107/RELAY-UI-FINAL-REPORT.md), [해시·검사 집계](../../audits/league-profile-step7-20261107/relay-ui-pitch-label-final-summary.json), `B/relay-browser-regular-20261107/report.json`.

최종 웹 빌드는 `dist/index.html`, **10,558,181 bytes**, SHA **`ee668b9b05408abc0d7414394199b91099c022a8df16608076396bf60e59a2ef`**다. 이번 단계에서 최종 EXE 재패키징·native 저장을 반복하지 않았다. 6단계의 EXE 증거와 11단계에서 할 최종 native 검사를 구분한다.

## 4. 메모리·프레임 검사

**보완 측정의 사전 선언 범위에서 +10% 조건을 충족했다.** 아래 최초 결과는 실패로 보존하며 서로 다른 측정 방법의 값을 합치지 않는다.

`B/draft-performance/measured-single-layout/report.json`은 실제 12+2 NPB 형상과 KBO 10개를 순환한 대응 14슬롯, cache-cold/warm, 3회 반복을 측정한다. 같은 1280×1000, DPR 1, 35,000석, 관중·1초 전체 애니메이션·최소 30 RAF를 쓴다. 구장별 원자료·중앙값·최악 구장과 실제 WebGL/2D 성공 경로를 저장한다.

기준은 priming 이전이다. warm 추가 사용량은 별도로 기록한다. 공개 캐시를 비우는 것은 JIT·GPU 드라이버·프로세스 allocator의 완전 초기화가 아니다. V8 heap, Windows renderer private bytes, DOM, canvas/texture 추정량은 겹치므로 더하지 않는다. native 총량과 증분을 따로 보고하고 누락·음수 증분을 통과 값으로 바꾸지 않는다. 실제 GPU VRAM은 직접 측정하지 않는다. 프레임 시간은 메모리 +10% 판정과 별개다.

6단계와 최종 벤더의 KBO JPEG 비교는 **배경 바이트 비교만** 한다. 선수·공·문자·CSS·애니메이션 전체 화면 픽셀 보존으로 확대하지 않는다. exporter의 esbuild 가상 입력 오류는 감사 하네스에서 수정하고 `exporter-failure-history.json`에 보존했다. 생산 게임 오류가 아니다.

최초 측정은 168회·실제 WebGL2·실행 오류 0이며 KBO JPEG 10개가 6단계와 바이트 단위로 같았다. 단, baseline의 캐시 조회 API 부재로 반복 형상의 렌더 경로 일부는 확인되지 않으므로 JPEG 일치와 경로 확인을 구분한다. 최초 필수 usedSize 증가량 비교에는 두 초과가 남았다: cold 신생 구장 표본 최대 40.4454배, warm npb-p03 보유 증가분 1.10744배. 원본 `allRequiredMemoryWithinTenPercent=false`와 native 증가분의 별도 초과·판정 불가를 보존한다.

[오프라인 진단](../../audits/league-profile-step7-20261107/draft-performance/measured-single-layout-flow-diagnosis.md)은 cold의 세 번째 반복만 GC 전 표본 크기가 크게 다르고 GC 후에는 NPB가 92 bytes 적었던 점, warm의 최종 heap은 같거나 작으면서 시작값이 달랐던 점을 기록한다. 자동 GC 사건을 기록하지 않아 원인은 확정하지 않는다. 또한 168행 중 155행은 외부 backing 저장량 증가가 JPEG 문자 수와 같아 usedSize만으로 이미지 캐시 비용을 설명할 수 없다. [CDP 공식 필드 정의](https://raw.githubusercontent.com/ChromeDevTools/devtools-protocol/master/json/js_protocol.json)의 JS heap·embedder heap·외부 저장 영역을 별도로 해석한다.

후속 `B/draft-performance/followup-fresh-browser/protocol.json`은 실행 전에 선언했다(SHA `1c2c5e816c4f77c9dc0eec9608eedb8d6b31610e03540f73410fd15efdbca04e`). 구장·반복·리그마다 새 브라우저, 84개 lifetime의 cold→warm 168회다. JS·외부 저장·embedder의 GC 후 절대 사용량/관측 최대값과 renderer private 절대량 7지표를 비교하고, 각 3회 중앙값의 14쌍·전체·최악 구장 224개 판정을 요구한다. 증분·예약 heap·타이밍은 원자료와 함께 진단용으로 분리한다. 이는 원래 실패를 소급 변경하는 것이 아니라 다른 구장의 누적 초기 상태를 없애고 빠진 이미지 영역을 측정하는 새 방법이다. 렌더 직후·디코드 후·애니메이션 전·40ms 간격·종료·GC 후를 기록하되 동기 렌더 내부의 진짜 연속 최고점이나 VRAM을 측정했다고 주장하지 않는다.

후속 실행은 2026-11-07 07:57:48~08:06:24 JST, **515.261초**, 실제 WebGL2 168회·오류 0·판정 불가 0이다. 프로토콜은 07:51:12 JST에 선언되어 결과보다 앞선다. 전체 224개 필수 비교가 1.10 이하이며 가장 큰 비율은 **1.0139748(+1.3975%)**다. 환경은 Windows x64, AMD Ryzen 7 9800X3D/16 logical cores, Chrome 156.0.8078.80 headless이다. 전체 게임·세이브를 제외한 동일 렌더러 조건이며 일반 플레이 세이브 전체 메모리나 실제 GPU VRAM에 대한 판정이 아니다.

| 개별·전체·최악 구장 비교를 합친 지표별 최대 증가율 | 결과 |
| --- | ---: |
| GC 후 JS heap 절대 사용량 | +0.004% |
| GC 후 외부 backing 절대 사용량 | +0.821% |
| GC 후 embedder heap 절대 사용량 | +0.162% |
| renderer 프로세스 private 절대 사용량 | +1.398% |
| JS heap 관측 최대 | +0.827% |
| 외부 backing 관측 최대 | +0.830% |
| embedder heap 관측 최대 | +1.069% |

원자료는 `B/draft-performance/followup-fresh-browser/measured-full-catalogue/report.json`이다. cold/warm의 해제 후 표본은 둘 다 **두 실행을 마친 뒤의 공통 표본**이다. 각 cold 직후 캐시를 지웠다는 뜻이 아니다. 추가로 [최종 성능 감사](../../audits/league-profile-step7-20261107/draft-performance/FINAL-PERFORMANCE-REPORT.md)에 원자료 재계산과 프레임 수치·측정 한계를 둔다.

## 5. 고정 값과 남은 범위

- `SIM_VERSION`·공통 릴리스: **2.0.77**, 변경 없음.
- KBO golden: **`9865d66f11000b78b97ddb0f3b66476c1fcd9546a9213c50bc23c55b148fba30`**.
- NPB 프로필: **npb-2026-v3**. NPB golden: **`805410ee866438dc122a6b0a9779dc74034e2c10cd4236d25c18317205c4a4b9`**.
- Draft Room·기존 미국 상세·KBO golden 검사 파일을 수정하지 않았다. 원래 `main`은 `7553f5cb3de88e40271678467b00689dac3a66d2` 그대로다.
- 당시 구장 스냅샷이 없는 과거 경기는 현재 구장 형상으로 표시하고 이를 안내한다. 완료된 결과를 재계산하지 않는다.
- 390px 필드에는 원래 위치 배치에서 긴 선수 이름이 겹치는 한계가 있다. 긴 fixed modal의 locator PNG가 viewport 밖을 자르는 부분은 별도 상·하단 PNG로 확인했다. 이를 이름 충돌까지 모두 해결했다고 설명하지 않는다.
- 기상 확률·피해액·일부 펜스 형상·재편성 모형의 현실성은 게임 가정/확인 필요 목록으로 유지한다. NPB 평균 성적 보정은 10단계다.
- 다음은 8단계 MLB다. 연고지·지구 편성 두 질문은 미응답 상태이며, 답변 전에는 32구단 편성을 임의 확정하지 않는다. 9~11단계·최종 배포는 완료되지 않았다.

**병합 가능 여부:** 전체 작업 완료 전이며 사용자가 결정한다. 이번 단계에서 merge/push하지 않는다.
