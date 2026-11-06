import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLocale, setLocale, k } from '../src/i18n';
import { setEra } from '../src/league/era';
import { createOverseasClubs } from '../src/league/overseas-clubs';
import { npbClubs, NPB_CLUBS, npbClubName } from '../src/rules/profiles/npb-clubs';
import { fictionalTeamView, loadFictionalNames, overseasClubLabel, saveFictionalNames } from '../src/presentation/fictional-labels';
import { profileSaveText, saveSlotStatus } from '../src/ui/profile-save-ui';
import type { NamedSaveSummary } from '../src/save/slots';
import { profileFoundingK, profileFoundingT } from '../src/ui/profile-founding-ui';

const memory = () => {
  const values = new Map<string,string>();
  vi.stubGlobal('localStorage', {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)});
  loadFictionalNames();
};
afterEach(() => { memory(); setLocale('ko'); setEra(null); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('NPB display identity', () => {
  it('keeps KBO founding text exact and uses the NPB fee policy in other locales', () => {
    setEra(null);
    const key='ui.newGame.newGame.f0854faa';
    expect(profileFoundingK(key,{y0:2026})).toBe(k(key,{y0:2026}));
    vi.stubEnv('VITE_LEAGUES','npb');setEra({league:'npb'});setLocale('en');
    expect(profileFoundingT(key,{y0:2026})).toBe('2026: found a Japanese-format expansion club');
    const fees=profileFoundingT('ui.newGame.newGame.603e6670');
    expect(fees).toContain('deposit');
    expect(fees).not.toMatch(/KBO|KRW|100억|10억/);
  });
  it('localizes preset fields without changing canonical state or custom names', () => {
    const team = npbClubs()[0]!, before = JSON.stringify(team);
    for (const locale of ['ko','en','ja'] as const) {
      const view = fictionalTeamView(team,locale);
      expect(view.name).toBe(npbClubName(NPB_CLUBS[0]!,locale));
      expect(view.id).toBe(team.id);
    }
    expect(JSON.stringify(team)).toBe(before);
    expect(fictionalTeamView({...team,name:'Player custom name'},'ja').name).toBe('Player custom name');
  });

  it('persists new overseas IDs while retaining legacy override precedence', () => {
    memory();
    const clubs=createOverseasClubs('display-seed'), extra=clubs.find(club=>!club.legacyDisplayId)!, legacy=clubs.find(club=>club.legacyDisplayId)!;
    const before=JSON.stringify(clubs);
    saveFictionalNames({[`overseas:${extra.id}`]:'Custom club',[`overseas:${legacy.id}`]:'New ID override',[legacy.legacyDisplayId!]:'Legacy override'});
    loadFictionalNames();
    expect(overseasClubLabel(extra.id,extra.names,undefined,'ja')).toBe('Custom club');
    expect(overseasClubLabel(legacy.id,legacy.names,undefined,'en')).toBe('Legacy override');
    expect(JSON.stringify(clubs)).toBe(before);
    saveFictionalNames({});
    expect(overseasClubLabel(extra.id,extra.names,undefined,'ja')).toBe(extra.names.ja);
  });

  it('keeps existing KBO modal copy fixed while localizing the new profile path', () => {
    const original=profileSaveText('title');
    for (const locale of ['ko','en','ja'] as const) {
      setLocale(locale);
      expect(profileSaveText('title')).toBe(original);
      expect(profileSaveText('title',true)).toBeTruthy();
    }
    setLocale('en');
    expect(profileSaveText('title',true)).toBe('Save and load');
  });

  it('projects NPB farm phase from summary metadata without rewriting a save', () => {
    const row:NamedSaveSummary={slot:'manual-fixture',name:'Typed title',kind:'manual',savedAt:'2026-11-07T00:00:00Z',team:'Typed team',year:2027,phase:'legacy phase',phaseCode:'futures',status:'original status',problem:null,mode:'korean',league:'npb'};
    const before=JSON.stringify(row);
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(saveSlotStatus(row)).toContain('Farm league');
    expect(saveSlotStatus({...row,league:undefined})).toBe('original status');
    expect(JSON.stringify(row)).toBe(before);
  });
});
