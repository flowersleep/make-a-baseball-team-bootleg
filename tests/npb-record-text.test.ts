import { afterEach, expect, it, vi } from 'vitest';
import { applyLocale } from '../src/i18n/runtime';
import { displayText } from '../src/i18n';
import { setEra } from '../src/league/era';
import { foundClub } from '../src/league/expansion';
import { briefing } from '../src/league/briefing';
import { boxView } from '../src/league/views';
import { createOverseasClubs } from '../src/league/overseas-clubs';
import { profilePostingState } from '../src/league/profile-posting';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { npbNameLabel } from '../src/rules/profiles/npb-names';
import { profileFieldName, profileBiographyText } from '../src/ui/profile-biography';
import { profileClubLabel, profileBoxView, profileTransactionText } from '../src/ui/profile-record-text';
import { profileBriefing } from '../src/ui/profile-briefing';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import resources from '../src/i18n/profiles/npb.json';
import messages from '../src/i18n/profiles/posting-market.json';

afterEach(async () => { setEra(null); vi.unstubAllEnvs(); await applyLocale('ko', false); });
const fixture = () => {
  vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' });
  return buildNpbProfileFixture().snapshot!.state as LeagueState;
};

it('localizes generated school/pathway/birthplace and field names before shortening', async () => {
  fixture();
  for (const locale of ['en', 'ja'] as const) {
    await applyLocale(locale, false);
    for (const club of resources.clubs) {
      expect(profileBiographyText(club.city.ko)).toBe(club.city[locale]);
      for (const kind of ['high', 'college', 'corporate'] as const)
        expect(profileBiographyText(`${club.city.ko} ${resources.biography[kind].ko}`)).not.toMatch(/[가-힣]/);
    }
    expect(profileBiographyText('사회인')).toBe(resources.biography.pathway.corporate[locale]);
    expect(profileFieldName('다카하시 소마')).toBe(locale === 'en' ? 'Soma' : 'ソウマ');
    expect(profileBiographyText('사용자 학교')).toBe('사용자 학교');
    // Unknown multiword names keep the old field-label rule; never discard extra input via the name catalog.
    expect(profileFieldName('다카하시 소마 Custom')).toBe('Custom');
  }
  setEra(null);
  expect(profileFieldName('다카하시 소마')).toBe('소마');
  expect(profileBiographyText('도쿄 가상 고교')).toBe('도쿄 가상 고교');
});

it('projects stored posting notices including legal failure reasons without changing their records', async () => {
  const state = fixture(), clubs = createOverseasClubs(state.seed);
  profilePostingState(state).clubs = clubs;
  const club = clubs[0]!, player = Object.values(state.players)[0]!;
  const values = { name: player.name, club: club.names.ko, years: '4', total: '31500000', fee: '281250', bonus: '1125000',
    opening: '2026-11-01', deadline: '2026-12-15' };
  const text = (key: keyof typeof messages) => messages[key].ko.replace(/\{(\w+)\}/g, (token, key: string) => values[key as keyof typeof values] ?? token);
  const before = JSON.stringify(state);
  for (const locale of ['en', 'ja'] as const) {
    await applyLocale(locale, false);
    for (const key of ['scheduled', 'opened', 'major', 'minor', 'failed'] as const) {
      const rendered = profileTransactionText(state, text(key));
      // NameLinks recognizes both canonical and localized names, without changing saved identity.
      expect(rendered).toContain(npbNameLabel(player.name, locale));
      expect(rendered).not.toMatch(/[가-힣]/);
      expect(rendered).not.toContain('$$');
      if (key === 'major' || key === 'minor') expect(rendered).toContain(club.names[locale]);
    }
    const failure = `${text('failed')} ${messages.registration.ko}`;
    expect(profileTransactionText(state, failure)).not.toMatch(/[가-힣]/);
    expect(profileTransactionText(state, '사용자가 쓴 기록')).toBe('사용자가 쓴 기록');
  }
  expect(JSON.stringify(state)).toBe(before);
  setEra(null);
  expect(profileTransactionText(state, text('minor'))).toBe(text('minor'));
});

it('localizes only team fields in active-draft and trade logs, preserving player and custom names', async () => {
  const state = fixture(), a = state.teams[0]!, b = state.teams[1]!;
  const player = Object.values(state.players)[0]!, other = Object.values(state.players)[1]!;
  const active = `현역 드래프트: ${a.short} → ${b.short}, ${player.name}`;
  const trade = `트레이드: ${a.short} ${player.name} ↔ ${b.short} ${other.name} (마감 직전)`;
  for (const locale of ['en', 'ja'] as const) {
    await applyLocale(locale, false);
    for (const text of [active, trade]) {
      const result = profileTransactionText(state, text);
      expect(result).not.toMatch(/[가-힣]/);
      expect(result).toContain(npbNameLabel(player.name, locale));
    }
    expect(profileClubLabel(state, `${a.short}라는 사용자명`)).toBe(`${a.short}라는 사용자명`);
  }
  a.name = '사용자 구단명'; a.short = '사용자약칭';
  expect(profileClubLabel(state, a.name)).toBe(a.name);
  expect(profileClubLabel(state, a.short)).toBe(a.short);
  setEra(null);
  expect(profileTransactionText(state, active)).toBe(active);
});

it('projects box-score club fields once, preserving custom names and stored boxes', () => {
  const state = fixture(), [away, home] = state.teams;
  state.boxes = { example: { id: 'example', date: '2026-03-27', away: away!.id, home: home!.id,
    innings: 9, line: [[0], [1]], rhe: [[0, 0, 0], [1, 1, 0]], bat: [[], []], pit: [[], []] } };
  const raw = boxView(state, 'example')!, before = JSON.stringify(state);
  const shown = profileBoxView(state, raw, 'en')!;
  expect(shown.home.name).not.toMatch(/[가-힣]/);
  expect(shown.away.short).not.toMatch(/[가-힣]/);
  expect(raw.home.name).toBe(home!.name);
  expect(JSON.stringify(state)).toBe(before);
  home!.name = 'My Custom Club'; home!.short = 'MCC';
  expect(profileBoxView(state, boxView(state, 'example'), 'ja')!.home.short).toBe('MCC');
  setEra(null);
  expect(profileBoxView(state, raw, 'en')).toBe(raw);
});

it('uses the exact native briefing amount instead of interpreting it as Korean won', async () => {
  const state = fixture();
  foundClub(state, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id,
    parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal',
    scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  state.user!.fund = -8680;
  const before = JSON.stringify(state);
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    const item = profileBriefing(state).find((entry) => entry.id === 'fund-negative')!;
    expect(item).toBeDefined();
    const text = displayText(item.facts[0]!);
    expect(text).toContain(locale === 'en' ? '86,800,000' : '8,680');
    expect(text).toContain(locale === 'en' ? '¥' : locale === 'ja' ? '円' : '엔');
    expect(text).not.toMatch(/원|ウォン|₩/);
  }
  expect(JSON.stringify(state)).toBe(before);
  setEra(null);
  expect(profileBriefing(state)).toEqual(briefing(state));
});
