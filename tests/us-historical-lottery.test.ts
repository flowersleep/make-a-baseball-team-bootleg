import {expect,it} from 'vitest';
import {createUSClubNames} from '../src/leagues/us/names';
import {reconstructUSHistoricalLotteries,validateUSHistoricalLotteries} from '../src/leagues/us/historical-lottery';
import {usFixedClubClassification} from '../src/leagues/us/club-classification';
import {buildUSFoundingDraftOrder} from '../src/leagues/us/founding-draft-order';
import type {USProgressionRecords} from '../src/leagues/us/state';
it('reconstructs only saved lotteries from observed results, respects repeat limits, and survives reload',()=>{
 const clubs=createUSClubNames('lottery-history',[{id:'new-a',league:'A',division:'east',city:{ko:'가',en:'A',ja:'ア'}},{id:'new-b',league:'B',division:'west',city:{ko:'나',en:'B',ja:'イ'}}]).slice(0,30).map(c=>c.id);
 // Scripted draws are test data only; no production standings are generated here.
 const seasons=Array.from({length:11},(_,n)=>({year:2015+n,qualifiers:clubs.slice(18),scores:clubs.map((home,i)=>({id:`${n}:${i}`,date:`${2015+n}-03-26`,level:'MLB' as const,home,away:clubs[(i+1)%30]!,hs:1,as:0,innings:9}))}));
 const before=JSON.stringify(seasons),book=reconstructUSHistoricalLotteries('lottery-history',seasons);
 expect(book.years).toHaveLength(11);expect(JSON.stringify(seasons)).toBe(before);validateUSHistoricalLotteries(JSON.parse(JSON.stringify(book)));
 expect(reconstructUSHistoricalLotteries('lottery-history',JSON.parse(before))).toEqual(book);
 for(const [i,row] of book.years.entries())for(const id of row.draw.picks){
  const payee=usFixedClubClassification(id,false).payee,prior=book.years[i-1]?.draw.picks.includes(id),twoAgo=book.years[i-2]?.draw.picks.includes(id);
  expect(!payee&&prior||prior&&twoAgo).not.toBe(true);
 }
 const bad=structuredClone(book);bad.years[0]!.draw.rolls[0]=0;expect(()=>validateUSHistoricalLotteries(bad)).toThrow();
});
it('connects the saved past lotteries to founding priority, PPI and observed QO consequences',()=>{
 const seed='founding-order',clubs=createUSClubNames(seed,[{id:'new-a',league:'A',division:'east',city:{ko:'가',en:'A',ja:'ア'}},{id:'new-b',league:'B',division:'west',city:{ko:'나',en:'B',ja:'イ'}}]).slice(0,30).map(c=>c.id),qualifiers=clubs.slice(18);
 const seasons=Array.from({length:11},(_,n)=>({year:2015+n,qualifiers,scores:clubs.map((home,i)=>({id:`${n}:${i}`,date:`${2015+n}-03-26`,level:'MLB' as const,home,away:clubs[(i+1)%30]!,hs:1,as:0,innings:9}))}));
 // Abbreviated postseason fixtures are isolated adapter test data.
 const post={champion:qualifiers[11],seeds:{A:qualifiers.slice(0,6),B:qualifiers.slice(6)},series:qualifiers.slice(0,11).map((low,i)=>({low,high:qualifiers[11],winner:qualifiers[11],round:i<4?'wc':i<8?'ds':i<10?'lcs':'ws'}))};
 const records={archives:seasons.map(s=>({year:s.year,regular:s.scores,postseason:post})),historicalLottery:reconstructUSHistoricalLotteries(seed,seasons),prospects:{closedYears:[2025],awards:[{year:2025,clubId:clubs[0],id:'ppi'}]},budget:{actuals:[{year:2025,cbt:Object.fromEntries(clubs.map(c=>[c,{tax:{total:0,draftPickPenalty:false}}]))}],winters:[{year:2025,qo:{signings:[{id:'qo',fromClub:clubs[1],toClub:clubs.find(c=>!usFixedClubClassification(c,false).payee),compensation:{draftYear:2026,awardBand:'afterCBB',penalty:{selectionRanks:[2],internationalUSD:500000}}}]}}]}} as unknown as USProgressionRecords;
 const before=JSON.stringify(records),order=buildUSFoundingDraftOrder({seed,year:2026,priorityClubs:['new-a','new-b'],records});
 expect(JSON.stringify(records)).toBe(before);expect(order.lottery).toEqual(records.historicalLottery!.years.at(-1)!.draw);
 for(let round=1;round<=20;round++)expect(order.slots.filter(s=>s.kind==='standard'&&s.round===round).slice(0,2).map(s=>s.clubId)).toEqual(['new-a','new-b']);
 expect(order.slots.filter(s=>s.kind==='cbB').slice(0,2).map(s=>s.clubId)).toEqual(['new-a','new-b']);
 expect(order.slots.filter(s=>s.kind==='ppi')).toHaveLength(1);expect(order.slots.filter(s=>s.kind==='qo')).toHaveLength(1);expect(order.forfeited).toHaveLength(1);
 expect(buildUSFoundingDraftOrder({seed,year:2026,priorityClubs:['new-a','new-b'],records:JSON.parse(before)})).toEqual(order);
});
