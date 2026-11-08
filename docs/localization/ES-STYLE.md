# 스페인어 문체 안내 (C9 ES1)

`docs/SPANISH-LOCALE-PLAN.md`의 결정을 번역자와 검수자가 바로 쓸 수 있게 정리한 것입니다. 용어는 `src/i18n/glossary.json`의 `es`가 기준입니다.

## 1. 기준

- **표준:** 중남미 중립 스페인어(es-419). 스페인 표현(vosotros, ordenador, coger 등)은 쓰지 않습니다.
- **호칭:** tú. 단장(플레이어)에게도 tú로 말합니다. usted는 쓰지 않습니다.
- **야구 용어:** 중남미 중계에서 쓰는 말을 우선합니다(jonrón, ponche, base por bolas, carrera impulsada, efectividad, mánager, bullpen). 영어 약어(AVG, OBP, SLG, ERA 대신 PCL)는 표의 머리처럼 좁은 칸에서만 씁니다.

## 2. 문장

- 문장 첫 글자와 고유명사만 대문자로 씁니다. 버튼과 제목도 문장형 대문자(Sentence case)입니다: "Guardar partida", "Mercado de agentes libres".
- 물음표와 느낌표는 여는 부호를 꼭 씁니다: ¿…?, ¡…!
- 짧은 버튼은 동사 원형(Guardar, Continuar, Firmar)으로 씁니다.
- 기사와 리포트는 3인칭 과거형, 안내 문구는 현재형입니다.

## 3. 성별과 자리표시자

- `{name}`이 들어가는 문장은 성별이 드러나지 않게 씁니다. 형용사를 사람에게 붙이는 대신 동사나 명사로 바꿉니다.
  - ✕ "{name} está contento con su contrato." → ○ "{name} acepta su contrato con satisfacción."
  - ✕ "Nuevo entrenador: {name}" (남성형 명사도 괜찮지만 직원·기자는 여성일 수 있음) → ○ "Se incorpora al cuerpo técnico: {name}"
- 선수는 모두 남성이므로 선수만 가리키는 문장(jugador, lanzador)은 남성형을 그대로 씁니다.
- 자리표시자, ICU 복수형(`{n, plural, one {...} other {...}}`), 태그는 그대로 둡니다. 스페인어 복수형은 one/other를 기본으로 두며, 큰 수는 Intl의 many 판정도 처리합니다. one/other를 지우거나 영어의 단수 문구를 그대로 복사하지 않습니다.

## 4. 숫자·날짜·금액

- 숫자: 천 단위 쉼표, 소수점 마침표(1,250.5). 타율류는 영어처럼 .312.
- 날짜: "12 de abril", 월 이름은 소문자. 표에서는 "12/4".
- 금액: 통화 기호와 축약(₩350 M, $1.2 M, ¥120 M). M = millones, 천 단위는 mil($1.5 mil). 큰 금액도 M 단위를 유지해 영어 B와 스페인어 billón의 차이를 피합니다.

## 5. 길이와 화면

- 스페인어는 영어보다 20~30% 깁니다. 버튼은 줄바꿈을 허용하고, 표 머리는 약어를 씁니다.
- 줄임말을 새로 만들지 않습니다. 용어집에 없는 약어가 필요하면 용어집에 먼저 넣습니다.

## 6. 실명 금지

- 구단·리그·대회 실명은 쓰지 않습니다(가상 명칭 규칙, `docs/LEAGUE-SCENARIOS-HANDOFF.md` 1장). 가상 명칭의 스페인어 번역은 ES2에서 기존 표시 이름을 기준으로 작성합니다. ES0에서는 영어 표시로 대체하며, 기존 저장의 ko/en/ja 이름 필드에 es를 추가하지 않습니다. 아래 번역 과정에서도 실존 구단의 별명이나 표장을 복원하지 않습니다.


## 7. ES0·ES1과 이후 번역의 경계

- 현재 언어 선택에는 Español을 표시하지 않습니다. `es.json`은 비어 있으며, 구조 검사는 es → en → ko 대체만 확인합니다.
- `npm run i18n:guard`는 `--pending es`로 기존 세 언어를 검사합니다. 이 통과는 스페인어 번역 완료를 뜻하지 않습니다. ES2에서는 `node scripts/i18n-check.mjs --only es --strict`로 별도로 검사합니다.
- TSV의 앞 네 열(key/ko/en/ja)은 필수이고 다섯 번째 es는 ES3 전까지 선택입니다. 빈 es 칸으로 기존 번역을 덮어쓰지 않습니다.
- `{name}`의 성별을 모르면 `contento`, `satisfecho/a`처럼 성별을 고정하거나 병기하지 않고 `muestra satisfacción`처럼 다시 씁니다. 인명은 기존 영어 열을 사용합니다.
- 용어집에서 2군은 리그 문맥에 따라 Futures / liga de granja / Triple-A를 구분합니다. 지명타자는 BD, 평균자책점은 PCL을 기본 약어로 씁니다.
- 원어민 검수와 실제 스페인어 화면·데스크톱 메뉴·Steam 소개문은 ES2~ES5의 별도 완료 조건입니다. 아직 수행한 것으로 표시하지 않습니다.
