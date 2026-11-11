import { expect,it,vi } from 'vitest';
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>true}));
import { measurementScope,measurementSummary,scoutingMeasurement,observationHistory,measuredRA9 } from '../src/league/club-measurements';
import { archiveObservations,openObservations,validObservationRecord } from '../src/league/club-observation-archive';
import { observationBalls,validObservations,type ObservationSeason } from '../src/league/club-observations';
import { packRows } from '../src/content/data/observation-codec';
import type { LeagueState } from '../src/league/state';
const book:ObservationSeason={v:1,bat:{0:[1,1,1,1,0,0,0,0,0,0,0,0]},parks:{u:{ev:packRows([[1601,20],[1502,-10]]),b:[2,2400,440,1300,200,840,1800,2600,400],field:{7:[1,750,1,0]},f:[1,750,1,0,900,1300,200],r:[2,1],form:{'2030-04-01':[50,2]},attack:{10:2}},away:{ev:packRows([[1753,30]])}}};
const state=()=>({user:{teamId:'u',equipment:['portableTracker','parkRadar']},players:{our:{teamId:'u',status:'active'},other:{teamId:'o',status:'active'},prospect:{teamId:null,status:'amateur'},foreign:{teamId:null,status:'freeAgent',origin:{kind:'foreign'}}}} as unknown as LeagueState);
it('limits new home-game readings without hiding free count summaries',()=>{
 const s=state();expect(measurementScope(s,'our',book).parks).toHaveLength(2);expect(measurementScope(s,'other',book)).toMatchObject({scope:'homeGames',allowed:true,parks:[book.parks.u]});
 s.user!.equipment=[];expect(measurementScope(s,'other',book)).toMatchObject({allowed:false,parks:[]});expect(book.bat?.[0]?.[0]).toBe(1);
 s.user!.equipment=['opticalTracking'];expect(measurementScope(s,'other',book).parks).toHaveLength(2);
 expect(measurementScope(s,'prospect',book).allowed).toBe(false);expect(measurementScope(s,'foreign',book).allowed).toBe(false);
 s.user!.equipment=['showcaseKit','globalFeed'];expect(measurementScope(s,'prospect',book).allowed).toBe(true);expect(measurementScope(s,'foreign',book).allowed).toBe(true);
});
it('archives every point and aggregate without changing values or filling absent history',()=>{
 const before=JSON.stringify(book),a=archiveObservations(book),decoded=openObservations(JSON.parse(JSON.stringify(a)));
 expect(validObservationRecord(a)).toBe(true);expect(decoded).toEqual(book);expect(JSON.stringify(book)).toBe(before);
 expect(observationBalls(decoded.parks.u?.ev)).toEqual([[1601,20],[1502,-10]]);
 const d=measurementSummary([decoded.parks.u!],false);expect(d).toMatchObject({batSpeed:120,homeToFirst:4.2,catchProbability:.75,extra:1,opportunities:2});
 expect(validObservationRecord(undefined)).toBe(true);expect(validObservationRecord({v:1,packed:{c:'bad!',p:{}}})).toBe(false);
});
it('scouting estimates use public report tools and never mutate the prospect',()=>{
 const p={id:'prospect',role:'H',bats:'우',throws:'우',position:'CF',origin:{kind:'domestic'},scouting:{tools:{contact:55,power:50,eye:50,speed:60,defense:50}},hidden:{current:{power:80}}} as any;
 const before=JSON.stringify(p),first=scoutingMeasurement(p);p.hidden.current.power=20;expect(scoutingMeasurement(p)).toEqual(first);p.hidden.current.power=80;expect(JSON.stringify(p)).toBe(before);
});

it('rejects invalid report indices and trailing archive fields before the UI reads them',()=>{
 for(const [key,index,length] of [['field',10,4],['spin',17,3]] as const)expect(validObservations({v:1,parks:{u:{[key]:{[index]:Array(length).fill(1)}}}})).toBe(false);
 expect(validObservations({v:1,bat:{12:Array(12).fill(1)},parks:{}})).toBe(false);
 const archive=archiveObservations(book);archive.packed.p.u+='!ignored';expect(validObservationRecord(archive)).toBe(false);
 expect(validObservationRecord({v:1,packed:{c:packRows([]),p:{u:packRows([[-1,1]])}}})).toBe(false);
});

it('keeps regular, farm, postseason and exhibition measurements separate',()=>{
 const s=state();s.year=2030;s.lines={};s.futures={lines:{}} as any;s.postLines={our:{observed:book,pit:{r:2,outs:27}}} as any;s.exhibition={year:2030,lines:{our:{observed:book,pit:{r:3,outs:27}}}} as any;
 s.players.our!.career=[];s.players.our!.post=[{year:2029,observed:archiveObservations(book),pit:{r:4,outs:27}}] as any;
 expect(observationHistory(s,'our').map(r=>r.key)).toEqual(['2030:post','2030:exhibition','2029:post']);
 expect(measuredRA9(s,2030,false,'post')).toBe(2);expect(measuredRA9(s,2029,false,'post')).toBe(4);expect(measuredRA9(s,2030,false,'exhibition')).toBe(3);
});
