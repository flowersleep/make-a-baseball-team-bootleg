import {expect,it,vi} from 'vitest';
const observed=vi.hoisted(()=>[] as number[]);
vi.mock('../src/leagues/us/playing-market-calendar',()=>({nextUSPlayingMarketEvent:(s:any)=>s.freeAgency.lastChecked===s.season.next?null:{date:s.season.schedule[s.season.next]?.date,kind:'round'}}));
vi.mock('../src/leagues/us/playing-market-actions',()=>({advanceUSPlayingMarketAction:()=>{throw Error('unused')},processUSPlayingMarketEvent:(s:any)=>{observed.push(s.season.next);s.freeAgency.lastChecked=s.season.next;return true;}}));
import {usRegularFixture} from './fixtures/us-game';
import {advanceUSProgression} from '../src/leagues/us/progression';
it('presents each just-advanced game cursor to the next daily market in one multi-day action',()=>{
 const s=usRegularFixture();s.freeAgency={lastChecked:-1} as never;observed.length=0;
 const result=advanceUSProgression(s,{type:'regular',days:2});
 expect(observed).toEqual([0,1]);expect('season'in result&&result.season.next).toBe(2);expect(s.season.next).toBe(0);expect((s.freeAgency as any).lastChecked).toBe(-1);
});
