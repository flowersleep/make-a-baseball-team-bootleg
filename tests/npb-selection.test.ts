import { afterEach, describe, expect, it, vi } from 'vitest';
import { era, leagueId, setEra } from '../src/league/era';
import { selectableProfiles, profileCreationKey, prepareLegacyAmericanContext, selectionText } from '../src/ui/profile-selection';
import { registerProfileForTest } from '../src/rules/profile';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { SCENARIOS } from '../src/league/scenarios';
import { foundingScenarioChoices } from '../src/ui/profile-scenarios';
import { profileSettingsVisibility } from '../src/ui/profile-settings';

afterEach(() => { vi.unstubAllEnvs(); setEra(null); });

describe('profile selection boundary', () => {
  it('exposes only migrated generic scenarios while retaining original numerical rules', () => {
    vi.stubEnv('VITE_LEAGUES','npb');
    const before=JSON.stringify(SCENARIOS), choices=foundingScenarioChoices('npb');
    expect(foundingScenarioChoices('kbo')).toBe(SCENARIOS);
    expect(choices.map((choice)=>choice.id)).toEqual(['comeback','fantasy','rescue','recession','unpopular','ward']);
    for(const choice of choices) {
      const original=SCENARIOS.find((row)=>row.id===choice.id)!;
      expect({fixed:choice.fixed,money:choice.money,crowd:choice.crowd,titleWithin:choice.titleWithin}).toEqual({fixed:original.fixed,money:original.money,crowd:original.crowd,titleWithin:original.titleWithin});
    }
    expect(JSON.stringify(SCENARIOS)).toBe(before);
  });

  it('does not offer Korean toggles that the NPB profile overrides', () => {
    vi.stubEnv('VITE_LEAGUES','npb');
    expect(profileSettingsVisibility({})).toMatchObject({veteran:true,developmentForeign:true,capForfeit:true,foreignFa:true,conditions:true});
    expect(profileSettingsVisibility({league:'npb'})).toMatchObject({veteran:false,developmentForeign:false,capForfeit:false,foreignFa:false,conditions:false,postingUnlimited:true});
  });
  it('keeps default production availability and opts NPB in explicitly', () => {
    vi.stubEnv('VITE_LEAGUES', '');
    expect(selectableProfiles()).toEqual(['kbo']);
    vi.stubEnv('VITE_LEAGUES', 'npb');
    expect(selectableProfiles()).toEqual(['kbo', 'npb']);
  });

  it('exposes the completed MLB profile only when enabled', () => {
    vi.stubEnv('VITE_LEAGUES', 'npb,mlb');
    expect(selectableProfiles()).toEqual(['kbo', 'npb', 'mlb']);
    vi.stubEnv('VITE_LEAGUES', '');
    expect(selectableProfiles()).toEqual(['kbo']);
    const remove = registerProfileForTest({...NPB_PROFILE, id: 'mlb'});
    try { expect(selectableProfiles()).toEqual(['kbo', 'mlb']); } finally { remove(); }
  });

  it('does not reuse an in-flight creation across profile and era changes', () => {
    const keys = ['kbo', 'npb'].flatMap((league) => [0, -10].map((era) => profileCreationKey('same-seed', era, league as 'kbo' | 'npb')));
    expect(new Set(keys).size).toBe(4);
    expect(profileCreationKey('same-seed', 0, 'kbo')).toBe('same-seed');
    expect(profileCreationKey('same-seed', -10, 'kbo')).toBe('same-seed|era-10');
  });

  it('restores the legacy US shell context without changing its files', () => {
    setEra({league: 'npb', era: -10});
    prepareLegacyAmericanContext();
    expect(leagueId()).toBe('kbo');
    expect(era()).toBe(0);
  });

  it('keeps localized UI labels separate from canonical founding defaults', () => {
    expect(selectionText('defaultCompany', {city: 'Niigata'}, 'en')).toBe('Niigata Holdings');
    for (const locale of ['ko', 'en', 'ja'] as const) {
      expect(selectionText('assignment', {}, locale)).toBeTruthy();
      expect(selectionText('companion', {}, locale)).toBeTruthy();
    }
    expect(selectionText('defaultCompany', {city: 'canonical'}, 'ko')).toContain('canonical');
  });
});
