import {afterEach,expect,it,vi} from 'vitest';
const gate=vi.hoisted(()=>({enabled:true}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {loadSave} from './helpers';
import {setEra} from '../src/league/era';
import {cityGoodwill,viewCity,syncClubCity,clubCityEffect,cityProjectProblem,requestCityProject,validClubCity} from '../src/league/club-city';
import {spend,checkSpend,SPEND} from '../src/league/spending';
import {campusGoodwill,syncCampus} from '../src/league/club-campus';
import {buyInvestment} from '../src/league/club-investments';
import {parentSupport,clubReport} from '../src/league/finance';
import {relocationDecision,relocate} from '../src/league/relocation';
import {SCENARIOS} from '../src/league/scenarios';
import {profileCashOperatingPlans} from '../src/league/profile-cash-state';
import {profileMonthlyFixedCash} from '../src/league/profile-cash-calendar';
import {registerProfileForTest} from '../src/rules/profile';
import {MLB_PROFILE} from '../src/rules/profiles/mlb';
import {CITY_PROJECTS} from '../src/content/city/districts';
import {CITIES} from '../src/club/cities';
const state=()=>{const s=loadSave('2.0.83');setEra(s);s.phase='offseason';s.offseason={year:s.year} as any;s.user!.fund=1e9;s.user!.settings.scenario=null;s.user!.independent=s.year;s.user!.spending={};return s;};
afterEach(()=>{gate.enabled=true;setEra(null);});
it('reads old saved investment counts without materializing city state or changing disabled games',()=>{
 const s=state();s.user!.spending={cityCount:4};const before=JSON.stringify(s);expect(cityGoodwill(s)).toBe(50);expect(campusGoodwill(s)).toBe(50);expect(viewCity(s).projects).toEqual([]);expect(JSON.stringify(s)).toBe(before);
 gate.enabled=false;syncClubCity(s);expect(s.user!.city).toBeUndefined();expect(cityProjectProblem(s,'plaza')).toBe('disabled');expect(clubCityEffect(s,'footfall')).toBe(0);
});
it('shares the same winter opportunity in both directions and preserves the old tier formula',()=>{
 const s=state();requestCityProject(s,'plaza');expect(checkSpend(s,'city')).not.toBeNull();expect(s.user!.spending?.cityCount).toBe(1);expect(s.user!.ledger.at(-1)?.capital).toBe(true);
 const other=state();syncClubCity(other);spend(other,'city',0);expect(cityProjectProblem(other,'plaza')).toBe('thisWinter');expect(cityGoodwill(other)).toBe(35);
 const t=state();requestCityProject(t,'shuttle');const one=t.clubs![t.user!.teamId]!.popularity;
 expect(t.user!.city?.goodwill).toBe(30);expect(t.user!.spending?.cityCount).toBe(1);expect(one).toBeGreaterThan(0);
 const t2=state();t2.user!.spending={cityCount:2};const pop=t2.clubs![t2.user!.teamId]!.popularity;requestCityProject(t2,'shuttle');expect(t2.clubs![t2.user!.teamId]!.popularity).toBe(Math.round(pop*(1+.01*SPEND.city.fade**2)));
});
it('uses fixed request results and charges neither money nor count for a denial',()=>{
 let denied=false,accepted=false;
 for(let i=0;i<100&&(!denied||!accepted);i++){
  const s=state();s.seed=`city-request-${i}`;s.user!.city={goodwill:70,projects:[]};const saved=structuredClone(s),cash=s.user!.fund;
  requestCityProject(s,'station');requestCityProject(saved,'station');expect(s).toEqual(saved);
  expect(s.user!.spending?.cityYear).toBe(s.year);expect(cityProjectProblem(s,'station')).not.toBeNull();
  if(s.user!.city!.projects.length){accepted=true;expect(s.user!.fund).toBe(cash-150000);expect(s.user!.spending?.cityCount).toBe(1);}
  else{denied=true;expect(s.user!.fund).toBe(cash);expect(s.user!.spending?.cityCount??0).toBe(0);expect(s.user!.log!.at(-1)!.text).toContain('거절');}
 }expect(denied&&accepted).toBe(true);
});
it('applies completed effects once and keeps goodwill within bounds',()=>{
 const s=state();s.user!.city={goodwill:90,projects:CITY_PROJECTS.map(p=>({id:p.id,readyIn:s.year+1}))};
 expect(clubCityEffect(s,'footfall')).toBe(0);expect(cityGoodwill(s)).toBe(90);s.year++;
 expect(clubCityEffect(s,'footfall')).toBe(7500);expect(clubCityEffect(s,'footfall','ai')).toBe(0);expect(cityGoodwill(s)).toBe(100);expect(cityGoodwill(s,s.year+10)).toBe(100);
 expect(validClubCity(s.user!.city)).toBe(true);expect(validClubCity({...s.user!.city,projects:[...s.user!.city.projects,s.user!.city.projects[0]]})).toBe(false);
});
it('counts asset and event goodwill once and keeps completed city projects with the club',()=>{
 const s=state();buyInvestment(s,'concert');buyInvestment(s,'solarRoof');s.user!.city={goodwill:30,projects:[{id:'festival',readyIn:s.year+1}]};s.year++;
 expect(cityGoodwill(s)).toBe(37);expect(cityGoodwill(s,s.year+10)).toBe(37);
 syncCampus(s);const assets=JSON.stringify({campus:s.user!.campus,city:s.user!.city,investments:s.user!.investments});
 const to=CITIES.find(c=>c.id!==s.user!.settings.cityId)!;relocate(s,to.id,s.year,false);
 expect(JSON.stringify({campus:s.user!.campus,city:s.user!.city,investments:s.user!.investments})).toBe(assets);
});
it('keeps development closed before independence and under a scenario firing lock',()=>{
 const s=state();delete s.user!.independent;expect(cityProjectProblem(s,'plaza')).toBe('closed');
 s.user!.independent=s.year;s.user!.settings.scenario=SCENARIOS.find(d=>d.locked.includes('firing'))!.id;
 expect(cityProjectProblem(s,'plaza')).toBe('closed');
});
it('adds surrounding foot traffic to concession income without inventing attendance',()=>{
 const s=state(),u=s.user!;s.gate={[u.teamId]:{games:10,fans:100000,sellouts:0,revenue:100000}};
 const before=clubReport(s,u.teamId,s.year,{});u.city={goodwill:30,projects:[{id:'plaza',readyIn:s.year}]};
 const after=clubReport(s,u.teamId,s.year,{});expect(after.fans).toBe(before.fans);expect(after.revenue.gate).toBe(before.revenue.gate);expect(after.revenue.concessions).toBeGreaterThan(before.revenue.concessions);
});
it('gives independent clubs no owner support or relocation demand, including preparation years',()=>{
 const s=state();expect(parentSupport(s,s.user!.teamId,100000,s.user!.firstTeamYear-1)).toBe(0);expect(relocationDecision(s,s.year+20)).toBeNull();
 const restore=registerProfileForTest(MLB_PROFILE);try{s.league='mlb';setEra(s);const plans=profileCashOperatingPlans(s,`${s.year}-01-31`);expect(profileMonthlyFixedCash(`${s.year}-01-31`,plans[s.user!.teamId]!).support).toBe(0);}finally{restore();}
});
import {fitWorldView} from '../src/content/iso/fit';
import {cityWorld} from '../src/content/iso/worlds';
import {cityLayout} from '../src/content/city/districts';
import {project,turn} from '../src/content/iso/iso';
it('fits completed city roofs inside both viewport sizes after every quarter turn',()=>{
 const world=cityWorld({districts:cityLayout('ulsan'),built:new Set(CITY_PROJECTS.map(p=>p.id)),investments:50,open:true,time:'day',seed:42});
 for(const [width,height] of [[980,440],[364,330]])for(let rot=0;rot<4;rot++){
  const v=fitWorldView(world,rot,width!,height!),tw=rot%2?world.d:world.w,td=rot%2?world.w:world.d;
  for(const item of world.items)for(const x of [item.x,item.x+item.w])for(const y of [item.y,item.y+item.d]){
   const [a,b]=turn(x,y,world.w,world.d,rot),[px,py]=project(a,b,item.h+.8,tw,td,{...v,cx:width!/2,cy:height!/2+v.dy});
   expect(px).toBeGreaterThanOrEqual(0);expect(px).toBeLessThanOrEqual(width!);expect(py).toBeGreaterThanOrEqual(0);expect(py).toBeLessThanOrEqual(height!);
  }
 }
});

import {createSceneCanvas,type World} from '../src/content/iso/scene';
it('selects visible city roofs without changing the campus selection filter',()=>{
 vi.stubGlobal('requestAnimationFrame',()=>1);vi.stubGlobal('cancelAnimationFrame',()=>{});
 const canvas={getContext:()=>({}),clientWidth:400,clientHeight:300,width:400,height:300} as unknown as HTMLCanvasElement;
 const scene=createSceneCanvas(canvas),world:World={w:10,d:10,time:'day',seed:1,terrain:()=>'grass',items:[{id:'station',look:'station',x:4,y:4,w:2,d:2,h:2}]};
 try{for(let rot=0;rot<4;rot++){
  scene.draw(world,{rot,tile:24});const [x,y]=turn(5,5,10,10,rot),[sx,sy]=project(x,y,2,10,10,{rot,tile:24,cx:200,cy:150});
  expect(scene.pickItem(sx,sy)).toBeNull();expect(scene.pickItem(sx,sy,new Set(['station']))).toBe('station');
 }}finally{scene.destroy();vi.unstubAllGlobals();}
});
