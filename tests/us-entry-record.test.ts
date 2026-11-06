import {it,expect} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {prepareHistoricalUSEntrant,prepareUSFirstEntry,professionalActivityAllowed,historicalFirstSigningDate} from '../src/leagues/us/entry-record';
import {createUSIdentity} from '../src/leagues/us/identity';
import {generateUSResidency} from '../src/leagues/us/entry-eligibility';

it('S15 moves first professional year to signing year without changing source abilities, birthdays or growth curves',()=>{
 const pool=developmentClass('s15',2026,0),before=JSON.stringify(pool),dates=new Set<string>();
 for(const p of pool){
  const result=prepareHistoricalUSEntrant('s15',p,2026);dates.add(result.entry.firstSignedOn);
  expect(result.player.proSince).toBe(2026);expect(p.proSince).toBe(2027);
  expect(result.player.hidden).toEqual(p.hidden);expect(result.player.scouting).toEqual(p.scouting);expect(result.player.birthday).toBe(p.birthday);
  expect(result.player.education.school).toBe('');expect(result.entry.dateBasis).toBe('historical-S15');
  expect(professionalActivityAllowed(result.entry,'2026-01-14')).toBe(false);
  expect(professionalActivityAllowed(result.entry,result.entry.firstSignedOn)).toBe(true);
  expect(professionalActivityAllowed(JSON.parse(JSON.stringify(result.entry)),'2027-01-01')).toBe(true);
 }
 expect(dates).toEqual(new Set(['2026-01-15','2026-07-15']));expect(JSON.stringify(pool)).toBe(before);
});
it('uses the exact actual action date rather than overwriting it with the historical template',()=>{
 const p=developmentClass('s15-action',2026,0).find(p=>generateUSResidency('s15-action',p.id,createUSIdentity('s15-action',p.id).birthCountry)==='draftRegion')!;
 const identity=createUSIdentity('s15-action',p.id),result=prepareUSFirstEntry('s15-action',p,identity,'2026-07-20','recorded-action');
 expect(result.entry.firstSignedOn).toBe('2026-07-20');expect(professionalActivityAllowed(result.entry,'2026-07-19')).toBe(false);
 expect(()=>prepareUSFirstEntry('s15-action',p,identity,'2026-07-20','historical-S15')).toThrow();
 expect(()=>prepareHistoricalUSEntrant('s15-action',p,2025)).toThrow();
 expect(()=>historicalFirstSigningDate('s15-action',p.id,identity.birthCountry,0)).toThrow();
});
it('does not accept an international signing outside its window or before the player is eligible',()=>{
 const p=developmentClass('s15-window',2026,0).find(p=>generateUSResidency('s15-window',p.id,createUSIdentity('s15-window',p.id).birthCountry)==='internationalRegion')!,identity=createUSIdentity('s15-window',p.id);
 for(const date of ['2026-01-14','2026-12-16'])expect(()=>prepareUSFirstEntry('s15-window',p,identity,date,'recorded-action')).toThrow();
 const tooYoung={...p,birthday:'2010-09-01'};
 expect(()=>prepareUSFirstEntry('s15-window',tooYoung,identity,'2026-01-15','recorded-action')).toThrow();
});
