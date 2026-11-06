import {it,expect} from 'vitest';
import {orderUSFixtures,type USSeasonGame} from '../src/leagues/us/fixtures';
const game=(extra:Partial<USSeasonGame>={}):USSeasonGame=>({id:'g',date:'2026-04-01',round:0,level:'AAA',home:'a',away:'b',...extra});
const order=(games:USSeasonGame[])=>orderUSFixtures(games,2026,new Set(['a','b','c']));
it('orders an explicit doubleheader by game number and leaves its source records untouched',()=>{
 const first=game({id:'z-first',gameNumber:1,regulationInnings:9}),second=game({id:'a-second',gameNumber:2,regulationInnings:7});
 const input=[second,first];expect(order(input)).toEqual([first,second]);expect(input).toEqual([second,first]);
});
it('rejects ambiguous, unmatched, duplicate and cross-opponent same-day games',()=>{
 for(const games of [[game(),game({id:'x'})],[game({gameNumber:2})],[game({gameNumber:1}),game({id:'x',gameNumber:1})],[game({gameNumber:1}),game({id:'x',away:'c',gameNumber:2})],[game(),game()],[game({gameNumber:1}),game({id:'x',gameNumber:2}),game({id:'y',gameNumber:2})]])expect(()=>order(games)).toThrow('US_RULE:calendar');
});
it('accepts separate affiliate games but never seven-inning major games or malformed calendar data',()=>{
 expect(order([game(),game({id:'major',level:'MLB'})])).toHaveLength(2);
 for(const extra of [{round:-1},{id:''},{date:'2026-02-30'},{date:'2025-04-01'},{home:'x'},{level:'MLB',regulationInnings:7},{regulationInnings:8}])expect(()=>order([game(extra as Partial<USSeasonGame>)])).toThrow();
});
