import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {k} from '../src/i18n';
import {loadLocale,registerNames} from '../src/i18n/runtime';
import {setEra} from '../src/league/era';
import type {LeagueState} from '../src/league/state';
import {profileStoryView,storyYen} from '../src/ui/profile-story-text';
import {profileBrawlBody} from '../src/ui/profile-brawl-text';
import messages from '../src/i18n/profiles/npb-brawl.json';
const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/npb-brawl-source.json.gz',import.meta.url))).toString());
const state=fixture.state as LeagueState;
beforeAll(async()=>{await Promise.all([loadLocale('en'),loadLocale('ja')]);});
beforeEach(()=>{vi.stubEnv('VITE_LEAGUES','npb');setEra(state);registerNames(Object.values(state.players).map(p=>p.name));});
afterEach(()=>{setEra(null);vi.unstubAllEnvs();vi.restoreAllMocks();});

it('localizes the fresh saved bench-clearing sample without changing any historical event or randomness',()=>{
 const before=JSON.stringify(state);vi.spyOn(Math,'random').mockImplementation(()=>{throw new Error('Display must not draw randomness');});
 for(const locale of ['ko','en','ja']as const)for(const item of state.news!){
  const view=profileStoryView(state,item,locale);
  expect(view.title+' '+view.body,`${locale}/${item.id}: placeholders`).not.toMatch(/\{\w+\}/);
  if(locale!=='ko')expect(view.title+' '+view.body,`${locale}/${item.id}`).not.toMatch(/[가-힣]/);
  expect(view.body).not.toMatch(/KBO|KRW|₩|ウォン|만 원|×10,000/);
  expect(view.facts).toBe(item.facts);expect(view.date).toBe(item.date);expect(view.players).toBe(item.players);
 }
 expect(JSON.stringify(state)).toBe(before);
});

it('preserves the actual five fresh-audit suspensions and player/club fines in native storage units',()=>{
 const cases=[['brawl-2026-0570',[6,9],[500,920,500]],['brawl-2026-0581',[3],[310]],['brawl-2026-0675',[4,5],[430,400,500]],['brawl-2026-0691',[5],[240]],['brawl-2026-0698',[6],[200,500]]]as const;
 for(const [id,games,fines]of cases){
  const item=state.news!.find(n=>n.id===id)!;expect(item).toBeDefined();
  for(const locale of ['ko','en','ja']as const){
   const view=profileStoryView(state,item,locale),expected=new Map<string,number>();
   for(const fine of fines){const amount=storyYen(fine,locale);expected.set(amount,(expected.get(amount)??0)+1);}
   for(const [amount,count]of expected)expect(view.body.split(amount)).toHaveLength(count+1);
   if(locale==='en')for(const count of games)expect(view.body).toContain(`${count}-game suspension`);
   if(locale==='ja')for(const count of games)expect(view.body).toContain(`出場停止${count}試合`);
  }
 }
 const fight=profileStoryView(state,state.news!.find(n=>n.id==='brawl-2026-0570')!,'en');
 expect(fight.body).toContain('throwing at a batter in retaliation');expect(fight.body).toContain('throwing punches in the brawl');
 const charge=profileStoryView(state,state.news!.find(n=>n.id==='brawl-2026-0698')!,'en');expect(charge.body).toContain('charging the mound and scuffling');
});

it('requires the source event and exact canonical sentence, preserves KBO and unknown edited text',()=>{
 const item=state.news!.find(n=>n.id==='brawl-2026-0698')!;
 for(const locale of ['ko','en','ja']as const){
  expect(profileStoryView({...state,league:undefined},item,locale)).toBe(item);
  expect(profileBrawlBody(state,{...item,id:'user-note'},locale,n=>storyYen(n,locale))).toBeNull();
  expect(profileBrawlBody(state,{...item,body:'A custom historical note.'},locale,n=>storyYen(n,locale))).toBeNull();
  const unknown={...item,body:k('league.brawl.text.892b6d1b',{name:'Custom Name',club:'Custom Club',games:2,fine:'1,200'})};
  const body=profileBrawlBody(state,unknown,locale,n=>storyYen(n,locale))!;
  expect(body).toContain('Custom Name');expect(body).toContain('Custom Club');expect(body).toContain(storyYen(1200,locale));
 }
 for(const row of Object.values(messages))for(const locale of ['ko','en','ja']as const){
  expect(row[locale]).not.toBe('');expect([...(row[locale].match(/\{\w+\}/g)??[])].sort()).toEqual([...(row.ko.match(/\{\w+\}/g)??[])].sort());
 }
});
