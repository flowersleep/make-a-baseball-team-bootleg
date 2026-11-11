import { afterEach, expect, it, vi } from 'vitest';
import { displayText, getLocale } from '../src/i18n';
import { applyLocale, setProfileNameLabel, registerNames } from '../src/i18n/runtime';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { MLB_NAMES, mlbIdentity, mlbLocalizedName } from '../src/rules/profiles/mlb-names';
import { mlbClubs, MLB_CLUBS, mlbClubName, mlbOwnerName, mlbParkName } from '../src/rules/profiles/mlb-clubs';
import { MLB_CITIES, MLB_CITY_LABELS } from '../src/rules/profiles/mlb-cities';
import { fictionalTeamView, fictionalLeagueView, MLB_FICTIONAL_CATALOG, FICTIONAL_CATALOG, saveFictionalNames, loadFictionalNames } from '../src/presentation/fictional-labels';
import { profilePlayerName, profileBiographyText, profileFieldName } from '../src/ui/profile-biography';
import { prepareLegacyAmericanContext } from '../src/ui/profile-selection';
import { loadSave } from './helpers';
import bio from '../src/i18n/profiles/mlb-names.json';
let unregister: (()=>void) | undefined;
afterEach(async ()=>{ unregister?.(); unregister=undefined; setEra(null); setProfileNameLabel(null); await applyLocale('ko',false); vi.unstubAllGlobals(); loadFictionalNames(); });
const activate=()=>{ unregister=registerProfileForTest(MLB_PROFILE); setEra({league:'mlb'}); setProfileNameLabel(MLB_NAMES.nameLabel!); };

it('uses saved multilingual player identity, including Japanese-origin US players, without changing records',async ()=>{
  activate(); const source=Object.values(loadSave('2.0.76').players).find(p=>p.origin.kind==='draftClass')!;
  const made=MLB_NAMES.draftClass([source],'display-biography')[0]!;
  const japanese=mlbLocalizedName(()=>0.42,new Set(),'japan');
  const player={...made,name:japanese.ko,origin:{...made.origin,identity:{...made.origin.identity!,names:japanese}}};
  const before=JSON.stringify(player);
  for(const locale of ['ko','en','ja'] as const){
    await applyLocale(locale,false); expect(profilePlayerName(player)).toBe(japanese[locale]);
    expect(profileBiographyText(player.education.pathText)).toBe(bio.note[locale]);
    expect(profilePlayerName({...player,name:'Edited identity'})).toBe('Edited identity');
  }
  expect(JSON.stringify(player)).toBe(before);
});

it('clears name caches when leaving MLB and preserves the original Korean-context output',async ()=>{
  const name=mlbLocalizedName(()=>0.31,new Set(),'west');
  await applyLocale('en',false); registerNames([name.ko]); const original=displayText(name.ko);
  activate(); expect(displayText(name.ko)).toBe(name.en);
  await applyLocale('ja',false); expect(displayText(name.ko)).toBe(name.ja);
  expect(profileFieldName(name.ko)).not.toMatch(/[가-힣]/);
  prepareLegacyAmericanContext(); await applyLocale('en',false); expect(displayText(name.ko)).toBe(original);
  setProfileNameLabel((value)=>value===name.ko?'Adapter-specific label':value);
  expect(displayText(name.ko)).toBe('Adapter-specific label'); setProfileNameLabel(null); expect(displayText(name.ko)).toBe(original);
});

it('projects only canonical MLB club/city/park fields and leaves original data and edits unchanged',async ()=>{
  const teams=mlbClubs(), before=JSON.stringify(teams), originalCatalog=JSON.stringify(FICTIONAL_CATALOG);
  for(const locale of ['ko','en','ja'] as const) {
    await applyLocale(locale,false);
    teams.forEach((team,index)=>{const club=MLB_CLUBS[index]!,view=fictionalTeamView(team,locale);
      expect(view.name).toBe(mlbClubName(club,locale)); expect(view.short).toBe(club.nickname[locale]);
      expect(view.parent.name).toBe(mlbOwnerName(club,locale)); expect(view.stadium.name).toBe(mlbParkName(club,locale));
    });
    expect(fictionalLeagueView({teams}).teams[0]!.name).toBe(mlbClubName(MLB_CLUBS[0]!,locale));
  }
  const edited={...teams[0]!,name:'Custom club',short:'My label',region:'Custom region',parent:{...teams[0]!.parent,name:'My company'},stadium:{...teams[0]!.stadium,name:'My park'}};
  expect(fictionalTeamView(edited,'ja')).toEqual(edited);
  expect(JSON.stringify(teams)).toBe(before); expect(JSON.stringify(FICTIONAL_CATALOG)).toBe(originalCatalog);
});

it('shows all four expansion cities and known default nicknames without rewriting custom fields',()=>{
  for(const city of MLB_CITIES) for(const locale of ['ko','en','ja'] as const) {
    const team={...mlbClubs()[0]!,id:'new',kind:'expansion' as const,name:`${city.name} 타이탄스`,short:city.name.slice(0,4),region:city.name,
      parent:{type:'midsize' as const,name:'Custom owner'},stadium:{...mlbClubs()[0]!.stadium,name:city.stadium.name}};
    const before=JSON.stringify(team), shown=fictionalTeamView(team,locale);
    expect(shown.name).toContain(MLB_CITY_LABELS[city.id]!.name[locale]); expect(shown.parent.name).toBe('Custom owner');
    expect(shown.stadium.name).toBe(MLB_CITY_LABELS[city.id]!.stadium[locale]); expect(JSON.stringify(team)).toBe(before);
  }
});

it('supports known name overrides and new shared-profile field overrides without changing legacy catalog rows',()=>{
  let text=''; vi.stubGlobal('localStorage',{getItem:()=>text,setItem:(_key:string,value:string)=>{text=value;}}); loadFictionalNames();
  const team=mlbClubs()[0]!, name=MLB_FICTIONAL_CATALOG.find(row=>row.clubId===team.id&&row.field==='name')!;
  expect(MLB_FICTIONAL_CATALOG).toHaveLength(120); expect(new Set(MLB_FICTIONAL_CATALOG.map(row=>row.id)).size).toBe(120);
  saveFictionalNames({[name.id]:'My club',[`profile:${team.id}:short`]:'Mine',[`profile:${team.id}:stadium`]:'My stadium'});
  const view=fictionalTeamView(team,'ja'); expect(view.name).toBe('My club'); expect(view.short).toBe('Mine'); expect(view.stadium.name).toBe('My stadium');
  const edited={...team,name:'Save-specific club'}; expect(fictionalTeamView(edited,'en').name).toBe('Save-specific club');
});
