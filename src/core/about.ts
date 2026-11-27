import { k as __i18n_k } from '../i18n/index';
import { GENERATIVE_STORY_ENABLED, STEAM_DISTRIBUTION } from './distribution';
/* What the game is and is not (V0.13, docs/PLAN-1.0.md §3): a free fan game that keeps the real club names
   without logos. Shown in the sidebar, the settings tab and the README. */
export const DISCLAIMER = STEAM_DISTRIBUTION
  ? '가상의 프로야구 리그에서 신생 구단을 운영하는 야구 시뮬레이션 게임입니다. 선수, 학교, 기록, 사건은 게임 속 가상 설정입니다.'
  : __i18n_k("core.about.dISCLAIMER.27f31bd5");

export const REPO_URL = 'https://github.com/MintSiru/make-a-baseball-team';
export const ISSUES_URL = `${REPO_URL}/issues`;
export const RULES_URL = `${REPO_URL}/blob/main/docs/RULES.md`;

/** Libraries bundled into the page, with their licences. */
export const OPEN_SOURCE: { name: string; license: string; url: string }[] = [
  { name: 'Preact', license: 'MIT', url: 'https://github.com/preactjs/preact' },
  ...(GENERATIVE_STORY_ENABLED ? [{ name: 'Anthropic TypeScript SDK', license: 'MIT', url: 'https://github.com/anthropics/anthropic-sdk-typescript' }] : []),
  { name: 'FormatJS ICU MessageFormat Parser', license: 'MIT', url: 'https://github.com/formatjs/formatjs' },
  { name: 'intl-messageformat', license: 'BSD-3-Clause', url: 'https://github.com/formatjs/formatjs' },
];
