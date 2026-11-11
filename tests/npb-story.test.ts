import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadLocale, registerNames } from '../src/i18n/runtime';
import { profileStoryIdentities } from '../src/ui/profile-story-identity';
import messages from '../src/i18n/profiles/npb-story.json';
import { setEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
import { profileAllStarSide, profileStoryView } from '../src/ui/profile-story-text';
const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/npb-story-source.json.gz',import.meta.url))).toString());
const state=fixture.state as LeagueState;
beforeAll(async()=>{await Promise.all([loadLocale('en'),loadLocale('ja')]);});
beforeEach(()=>{vi.stubEnv('VITE_LEAGUES','npb');setEra(state);registerNames(Object.values(state.players).map(p=>p.name));registerNames(fixture.staffNames);});
afterEach(()=>{setEra(null);vi.unstubAllEnvs();vi.restoreAllMocks();});
it('projects the entire native story audit sample without untranslated canonical Korean',()=>{
 const before=JSON.stringify(state),leftovers:unknown[]=[],rendered:unknown[]=[];
 vi.spyOn(Math,'random').mockImplementation(()=>{throw new Error('No story display randomness');});
 for(const locale of ['en','ja'] as const) for(const item of state.news??[]) {
   const view=profileStoryView(state,item,locale);rendered.push({locale,...view});
   for(const [field,texts]of [['title',[view.title]],['body',view.body.split('\n')],['detail',view.detail??[]],['quotes',view.quotes.flatMap(q=>[q.who,q.text])]] as const)
     for(const text of texts)if(/[가-힣]/.test(text))leftovers.push({locale,id:item.id,field,text});
   expect(view.facts).toBe(item.facts);expect(view.date).toBe(item.date);expect(view.players).toBe(item.players);
 }
 if(process.env.NPB_STORY_AUDIT) {
  writeFileSync(new URL('../../audits/league-profile-step6-20261107/story-final-leftovers.json',import.meta.url),JSON.stringify(leftovers,null,2));
  writeFileSync(new URL('../../audits/league-profile-step6-20261107/story-rendered-sample.json',import.meta.url),JSON.stringify(rendered,null,2));
 }
 expect(leftovers).toEqual([]);expect(JSON.stringify(state)).toBe(before);
});

const article=(id:string)=>{const result=state.news!.find(item=>item.id===id);if(!result)throw new Error(id);return result;};
it('shows the stored native contract amounts exactly once and retains all contract terms',()=>{
 const item=article('mv-fa-2027-01-04-d2019-p237');
 for(const locale of ['ko','en','ja'] as const){
   const view=profileStoryView(state,item,locale),text=[view.title,view.body,...view.detail??[]].join(' ');
   for(const number of ['1,062,000,000','161,000,000','163,000,000','86,000,000'])expect(text).toContain(number);
   expect(text).not.toMatch(/₩|KRW|ウォン|만 원|억원|From Snowfins Nam/);
   if(locale==='en'){expect(view.title).toContain('5 yrs');expect(view.body).toContain('stays with his original club Snowfins');}
 }
 const option=profileStoryView(state,article('mv-fa-2026-12-19-d2014-p044'),'en');
 expect(option.title).toContain('3+1 yrs');expect(option.body).toContain('After 3 years, the club decides whether to extend for 1 more year.');
 const trade=profileStoryView(state,article('mv-trade-2026-11-01-d2024-p050-d2014-p317'),'en');
 expect(trade.title).toContain('cash ¥180,000,000');
 expect(trade.body).toContain('165 1/3 IP');expect(trade.body).toContain('.595 OPS.');
});
it('preserves career fractions, negative WAR, and the recorded historic return-right outcome',()=>{
 for(const locale of ['ko','en','ja'] as const){
  const own=profileStoryView(state,article('mv-home-2026-12-19-d2011-p385'),locale);
  const free=profileStoryView(state,article('mv-home-2026-12-19-d2009-p380'),locale);
  expect(own.body).toContain(messages.legacyRecord[locale]);expect(free.body).toContain(messages.legacyRecord[locale]);
  expect(own.body).toContain('47 1/3');expect(free.body).toContain('182 2/3');
  expect(own.body).toContain('2015');expect(own.body).not.toContain('KBO');
  expect(free.body).toContain('211,000,000');
  if(locale==='en'){expect(own.body).toContain('posting club held his reserve rights');expect(free.body).toContain('original club released his reserve rights');}
  const sato=profileStoryView(state,article('mv-home-2026-12-11-d2012-p063'),locale);
  expect(sato.detail!.join(' ')).toMatch(/WAR -0\.4|-0\.4 WAR/);expect(sato.detail!.join(' ')).toContain('31 2/3');
 }
 const board=profileStoryView(state,article('board-2026'),'en');
 expect(board.body).toContain(messages.legacyRecord.en);expect(board.body).toContain('12 votes');expect(board.body).toContain('5 votes');expect(board.body).toContain('6 votes');expect(board.body).toContain('8 → 9 seasons');
});
it('uses one native-yen fine and retains the recorded reason and ejection',()=>{
 for(const locale of ['ko','en','ja'] as const)for(const [id,amount]of [['protest-2026-0743-npb-c03','500,000'],['protest-2026-0653-npb-c01','1,000,000']]as const){
  const view=profileStoryView(state,article(id),locale);
  expect(view.body.split(amount)).toHaveLength(2);expect(view.body).not.toMatch(/₩|×10,000|만 원|ウォン/);
  if(locale==='en'){expect(view.body).toContain('out/safe');expect(view.body).toContain('ejected');expect(view.body).toContain(`Fine: ¥${amount}.`);}
 }
});
it('renders the actual draft date and all ten saved candidates without September or one-month claims',()=>{
 for(const locale of ['ko','en','ja'] as const){
  const view=profileStoryView(state,article('draft-watch-2026-top10'),locale);
  expect(view.title).toContain('2026-10-22');expect(view.body).toContain('2026-10-22');expect(view.body).toContain('10. ');
  expect(view.detail).toHaveLength(10);expect(view.body).not.toMatch(/September|9월|9月|한 달|a month|1か月/);
  if(locale==='en')expect(view.body).toContain('late-August combine');
 }
});
it('projects actual profile series and all-star sides without dropping saved selections',()=>{
 const final=profileStoryView(state,article('series-mvp-2026-ks-npb-c05'),'en');
 expect(final.title).toContain('Japan Championship');expect(final.body).toContain('7 for 16, 3 HR, 7 RBI');
 for(const locale of ['ko','en','ja'] as const){
  const all=profileStoryView(state,article('allstar-elect-2026'),locale);
  expect(all.detail).toHaveLength(2);
  for(const side of ['dream','nanum']as const)expect(all.body).toContain(profileAllStarSide(state,side,'',locale));
  expect(all.detail!.join(' ').match(/★/g)).toHaveLength(24);
  expect(all.body).toContain('24');expect(all.body).not.toMatch(/Dream|Nanum|드림|나눔|ドリーム|ナヌム/);
 }
});
it('preserves every KBO article reference and unknown user-written identity strings',()=>{
 const kbo={...state,league:'kbo' as const};
 for(const item of state.news!)for(const locale of ['ko','en','ja']as const)expect(profileStoryView(kbo,item,locale)).toBe(item);
 expect(profileAllStarSide(kbo,'dream','original')).toBe('original');
 for(const locale of ['ko','en','ja']as const){
  expect(profileStoryIdentities(state,'스노우핀스톤 / 사용자 학교',locale)).toBe('스노우핀스톤 / 사용자 학교');
  const source={...article('mv-fa-2027-01-04-d2019-p237'),id:'user-authored',title:'사용자 기록',body:'가격 100만 원',detail:[],quotes:[]};
  const result=profileStoryView(state,source,locale);expect(result.body).not.toContain('¥');
 }
 const unknown={...article('draft-watch-2026-top10'),body:'User-edited preview'};
 expect(profileStoryView(state,unknown,'en').body).toBe(unknown.body);
});
