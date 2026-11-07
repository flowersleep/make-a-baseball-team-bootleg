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
- 자리표시자, ICU 복수형(`{n, plural, one {...} other {...}}`), 태그는 그대로 둡니다. 스페인어 복수형은 one/other이고, 100만 이상은 many가 될 수 있으므로 큰 수가 들어가는 문장은 many를 함께 둡니다.

## 4. 숫자·날짜·금액

- 숫자: 천 단위 쉼표, 소수점 마침표(1,250.5). 타율류는 영어처럼 .312.
- 날짜: "12 de abril", 월 이름은 소문자. 표에서는 "12/4".
- 금액: 영어 규칙처럼 통화 기호와 축약(₩350 M, $1.2 M, ¥120 M). M = millones.

## 5. 길이와 화면

- 스페인어는 영어보다 20~30% 깁니다. 버튼은 줄바꿈을 허용하고, 표 머리는 약어를 씁니다.
- 줄임말을 새로 만들지 않습니다. 용어집에 없는 약어가 필요하면 용어집에 먼저 넣습니다.

## 6. 실명 금지

- 구단·리그·대회 실명은 쓰지 않습니다(가상 명칭 규칙, `docs/LEAGUE-SCENARIOS-HANDOFF.md` 1장). 가상 리그명의 스페인어 표기는 `fictional-catalog.json`에 es 열이 생길 때(ES0) 정합니다: 예) "Liga Profesional de Corea", "Liga Profesional de Norteamérica".
