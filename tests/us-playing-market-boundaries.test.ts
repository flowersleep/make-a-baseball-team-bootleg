import {expect,it} from 'vitest';
import {usPlayingMarketFixture} from './fixtures/us-playing-market';
import {closeUSPlayingMarket,validateUSCompletedPlayingMarkets} from '../src/leagues/us/completed-playing-market';
import {nextUSPlayingMarketEvent} from '../src/leagues/us/playing-market-calendar';
import {processUSPlayingMarketEvent} from '../src/leagues/us/playing-market-actions';
it('archives continued talks without altering the live state and rejects unresolved legal transactions',()=>{
 const {s,f}=usPlayingMarketFixture(),before=JSON.stringify(f),out=closeUSPlayingMarket(f,'2027-10-15');
 expect(JSON.stringify(f)).toBe(before);expect(out.market.session.stage).toBe('complete');expect(out.market.session.market!.closed).toBe(true);
 expect(out.market.session.market!.order.every(id=>out.market.session.market!.talks[id]!.unsigned)).toBe(true);
 expect(()=>validateUSCompletedPlayingMarkets([JSON.parse(JSON.stringify(out))],s.seed,'2027-10-15')).not.toThrow();
 expect(()=>validateUSCompletedPlayingMarkets([out,out],s.seed,'2027-10-15')).toThrow();
 f.rosterJobs.pending={stage:'claimAssignment'} as never;expect(()=>closeUSPlayingMarket(f,'2027-10-15')).toThrow();
});
it('orders daily market actions before games but never advances past an earlier scheduled game',()=>{
 const {s}=usPlayingMarketFixture();expect(nextUSPlayingMarketEvent(s)).toEqual({date:'2027-05-01',kind:'round'});
 s.season.schedule=[{id:'prior',round:0,home:'club',away:'other',date:'2027-04-30',level:'MLB'}];
 const before=JSON.stringify(s);expect(()=>processUSPlayingMarketEvent(s)).toThrow();expect(JSON.stringify(s)).toBe(before);
});
it('keeps unanswered user roster review visible without mutating time or running games',()=>{
 const {s,f}=usPlayingMarketFixture();f.assignmentReviews.user={clubId:s.userClub,status:'review',notices:{},blocked:[]} as never;
 const before=JSON.stringify(s);expect(nextUSPlayingMarketEvent(s)?.kind).toBe('review');expect(processUSPlayingMarketEvent(s)).toBe(false);expect(JSON.stringify(s)).toBe(before);
});
