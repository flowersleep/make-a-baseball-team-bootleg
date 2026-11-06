import {expect,it} from 'vitest';
import {drawUSForfeitedPicks,distributeUSDraftPoolTax} from '../src/leagues/us/draft-redistribution';
it('weights both adopted ranks equally, preserves neutral expansion scores and saved no-repeat draws',()=>{
 const clubs=[{id:'low',wins:50,losses:112,commercialRevenueUSD:100},{id:'high',wins:100,losses:62,commercialRevenueUSD:200},{id:'new',wins:null,losses:null,commercialRevenueUSD:null}];
 const draw=drawUSForfeitedPicks('draw',clubs,['a','b','c','d']);
 expect(draw.weights.map(w=>[w.recordScore,w.revenueScore,w.weight])).toEqual([[3,3,.5],[1,1,1/6],[2,2,1/3]]);
 expect(new Set(draw.picks.slice(0,3).map(p=>p.clubId)).size).toBe(3);expect(draw.picks[3]!.eligible).toHaveLength(3);
 expect(drawUSForfeitedPicks('draw',JSON.parse(JSON.stringify(clubs)),['a','b','c','d'])).toEqual(draw);
 expect(drawUSForfeitedPicks('next',clubs,['e'],['low','high']).picks[0]!.clubId).toBe('new');
});
it('shares all tax exactly and uses a saved cutoff draw only when every payee exceeded its pool',()=>{
 const clubs=Array.from({length:8},(_,i)=>({id:String(i),payee:i<7,poolUSD:1000,overageUSD:i===7?20:0,taxCents:i===7?1500:0}));
 const normal=distributeUSDraftPoolTax('tax',clubs);expect(normal.equalShare).toEqual({numeratorCents:1500,denominator:7});expect(normal.tieDraws).toEqual({});expect(normal.recipients).not.toContain('7');
 for(const c of clubs){c.overageUSD=10;c.taxCents=750;}
 const all=distributeUSDraftPoolTax('tax',clubs);expect(all.recipients).toHaveLength(6);expect(all.totalTaxCents).toBe(6000);expect(Object.keys(all.tieDraws).length).toBeGreaterThan(0);expect(distributeUSDraftPoolTax('tax',clubs)).toEqual(all);
});
it('sorts a zero pool with positive spending after finite overage ratios',()=>{
 const clubs=Array.from({length:7},(_,i)=>({id:String(i),payee:true,poolUSD:i?1000:0,overageUSD:10,taxCents:i?750:1000}));
 const r=distributeUSDraftPoolTax('zero-pool',clubs);expect(r.recipients).toHaveLength(6);expect(r.recipients).not.toContain('0');expect(r.totalTaxCents).toBe(5500);
});
