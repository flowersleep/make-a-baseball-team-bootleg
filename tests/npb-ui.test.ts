import { afterEach, expect, it, vi } from 'vitest';
import { loadFictionalNames, saveFictionalNames } from '../src/presentation/fictional-labels';
import { applyLocale } from '../src/i18n/runtime';
import { foundClub } from '../src/league/expansion';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { setEra } from '../src/league/era';
import { leaguePrice } from '../src/league/fans';
import { marketingChoices, nativeTicketPrice, npbText, profileDisclaimer } from '../src/ui/profile-copy';
import { moneyShort, wonOfUsd } from '../src/ui/format';
import { storedFromUsd } from '../src/league/contracts';
import { profileBiographyText, profileEventName, profileNationalText } from '../src/ui/profile-biography';
import { overseasEntrySummary, overseasEntryDetail, profileOverseasClub } from '../src/ui/profile-overseas';
import type { OverseasEntryContract } from '../src/model/types';
import { eventsIn } from '../src/league/international';
import { decisionTip, decisionTips, nextLesson } from '../src/ui/tutorial';
import { npbGlossary } from '../src/ui/profile-help';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';
import resource from '../src/i18n/profiles/npb-ui.json';

afterEach(async () => { setEra(null); vi.unstubAllEnvs(); await applyLocale('ko', false); });
const npb = () => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); };

it('shows fractional stored ticket prices as yen and offers only actionable marketing amounts', async () => {
  npb();
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    expect(nativeTicketPrice(leaguePrice(2026))).toMatch(/3,200/);
    expect(nativeTicketPrice(leaguePrice(2026) * 1.05)).toMatch(/3,360/);
    expect(npbText('ticketBase', { price: nativeTicketPrice(leaguePrice(2026)) })).toContain('3,200');
  }
  expect(marketingChoices()).toContain(10_000);
  expect(marketingChoices().at(-1)).toBe(40_000);
  expect(marketingChoices().every((amount) => amount % 1000 === 0)).toBe(true);
  setEra(null);
  expect(marketingChoices()).toEqual(Array.from({ length: 17 }, (_, i) => i * 50_000));
});

it('converts overseas dollars at the selected profile rate without changing the Korean display path', () => {
  npb();
  expect(storedFromUsd(100_000)).toBe(1500);
  expect(wonOfUsd(100_000)).toBe(moneyShort(1500));
  setEra(null);
  expect(storedFromUsd(100_000)).toBe(14_000);
  expect(wonOfUsd(100_000)).toBe(moneyShort(14_000));
});

it('provides matching placeholders in all three languages for every new UI message', () => {
  const tokens = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const entry of Object.values(resource)) {
    expect(Object.keys(entry).sort()).toEqual(['en', 'ja', 'ko']);
    expect(tokens(entry.en)).toEqual(tokens(entry.ko));
    expect(tokens(entry.ja)).toEqual(tokens(entry.ko));
    expect(entry.en).not.toMatch(/[가-힣]/);
    expect(entry.ja).not.toMatch(/[가-힣]/);
  }
});


it('localizes only known Japanese biographies and event titles without changing custom text', async () => {
  npb();
  await applyLocale('en', false);
  expect(profileBiographyText('도쿄 가상 사회인팀')).toBe('Tokyo Fictional corporate club');
  expect(profileBiographyText('도쿄 사용자 학교')).toBe('도쿄 사용자 학교');
  expect(profileNationalText('대한민국')).toBe('South Korea');
  const event = eventsIn(2026).find((row) => row.kind === 'wbc')!;
  expect(profileEventName(event.id, event.name)).toBe('World Baseball Cup');
  expect(profileEventName(event.id, 'Custom Cup')).toBe('Custom Cup');
  await applyLocale('ja', false);
  expect(profileBiographyText('도쿄 가상 사회인팀')).toBe('東京架空社会人チーム');
  setEra(null);
  expect(profileBiographyText('도쿄 가상 사회인팀')).toBe('도쿄 가상 사회인팀');
});

it('shows minor bonuses and contract terms separately from major guarantees, using saved club identities', async () => {
  npb();
  const entry: OverseasEntryContract = { approved: true, signedOn: '2027-01-15', clubId: 'test-new-club',
    clubNames: { ko: '가상 구단', en: 'Fictional Club', ja: '架空球団' }, careerModel: 'original-annual-summary',
    kind: 'minor', bonusUSD: 500_000, releaseFeeUSD: 125_000, initialTermSeasons: 6,
    salaryStatus: 'not-simulated', serviceStatus: 'not-simulated' };
  const saved = JSON.stringify(entry);
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    expect(overseasEntrySummary(entry)).toContain(entry.clubNames[locale]);
    expect(overseasEntrySummary(entry)).toContain('500,000');
    expect(overseasEntryDetail(entry)).toContain('125,000');
  }
  expect(profileOverseasClub('another-club', 'Saved custom name', entry)).toBe('Saved custom name');
  expect(JSON.stringify(entry)).toBe(saved);
  await applyLocale('en', false);
  expect(overseasEntrySummary(entry)).not.toContain('guaranteed');
  expect(overseasEntrySummary({ ...entry, kind: 'major', guaranteedYears: 3, guaranteedUSD: 15_000_000 })).toContain('guaranteed');
});


it('uses Japanese policy values in all-language help, keeping unavailable Korean topics out', async () => {
  npb();
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    const text = npbGlossary().flat().join(' ');
    expect(text).not.toContain('Infinity');
    expect(text).not.toMatch(/\{\w+\}/);
    expect(text).toContain('145');
    expect(text).toContain('31');
    if (locale !== 'ko') expect(text).not.toMatch(/[가-힣]/);
    expect(decisionTip('secondSubmit')).not.toBeNull();
    expect(decisionTip('developmentRights')).not.toBeNull();
    expect(decisionTip('military')).toBeNull();
    expect(decisionTips().some(([kind]) => kind === 'secondProtect')).toBe(false);
  }
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  foundClub(s, { name: 'Test Comets', short: 'Comets', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: 'Example', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });
  s.user!.settings.tutorial = true;
  s.user!.tutorialSeen = ['welcome', 'decisions', 'grades', 'winter', 'lastWinter'];
  s.pending = { kind: 'secondSubmit', candidates: [], minimum: 2, maximum: 3 };
  const before = JSON.stringify(s);
  expect(nextLesson(s, { tab: 'todo' })?.id).toBe('decision-secondSubmit');
  expect(JSON.stringify(s)).toBe(before);
  setEra(null);
  expect(decisionTip('military')).not.toBeNull();
  expect(decisionTip('secondSubmit')).toBeNull();
});


it('honors tournament edits by stable identity even when profile translations differ', () => {
  npb();
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  loadFictionalNames();
  try {
    const event = eventsIn(2026).find((row) => row.kind === 'wbc')!;
    const saved = JSON.stringify(event);
    saveFictionalNames({ 'tournament:wbc': 'User Cup' });
    for (const locale of ['ko', 'en', 'ja'] as const) expect(profileEventName(event.id, event.name, locale)).toBe('User Cup');
    expect(profileEventName(event.id, 'Saved custom title', 'ja')).toBe('Saved custom title');
    expect(JSON.stringify(event)).toBe(saved);
  } finally { saveFictionalNames({}); vi.unstubAllGlobals(); }
});


it('replaces only the Japanese-profile footer and leaves distribution copy untouched elsewhere', async () => {
  const original = 'Original distribution notice';
  expect(profileDisclaimer(original)).toBe(original);
  npb();
  for (const locale of ['ko', 'en', 'ja'] as const) {
    await applyLocale(locale, false);
    expect(profileDisclaimer(original)).toBe(resource.disclaimer[locale]);
    expect(profileDisclaimer(original)).not.toMatch(/KBO|비상업/);
  }
  setEra(null);
  expect(profileDisclaimer(original)).toBe(original);
});
