import {it,expect} from 'vitest';
import {generateUSProspectSupply,checkUSProspectSupply} from '../src/leagues/us/prospect-supply';
import {developmentClass} from '../src/leagues/us/player-supply';
import {prepareUSFirstEntry} from '../src/leagues/us/entry-record';

it('preserves source abilities and all excess candidates while meeting both DG1 quotas',()=>{
 const s=generateUSProspectSupply('prospect-supply',2026,32,640);
 expect(checkUSProspectSupply(s)).toBe(true);expect(s.domestic.length).toBeGreaterThanOrEqual(960);expect(s.international.length).toBeGreaterThanOrEqual(640);
 const original=developmentClass('prospect-supply|live-amateurs',2026,0);
 for(const raw of original){const row=s.prospects[`us-amateur:2026:${raw.id}`]!;expect(row.player.hidden).toEqual(raw.hidden);expect(row.player.birthday).toBe(raw.birthday);expect(row.negotiationIntent).toBe(raw.amateur.intent??null);expect(row.player.education.history).toEqual([]);}
 const resumed=JSON.parse(JSON.stringify(s));expect(checkUSProspectSupply(resumed)).toBe(true);
 const duplicate=structuredClone(s);duplicate.domestic.push(duplicate.domestic[0]!);expect(checkUSProspectSupply(duplicate)).toBe(false);
});
it('signs from recorded Q1 qualifications after N1 has removed the original biography',()=>{
 const s=generateUSProspectSupply('eligible-signing',2026,30,600),row=s.prospects[s.domestic[0]!]!;
 expect(row.player.origin.entryCategory).toBe('');
 expect(()=>prepareUSFirstEntry(s.seed,row.player,row.identity,'2026-07-15','recorded-action')).toThrow();
 const prepared=prepareUSFirstEntry(s.seed,row.player,row.identity,'2026-07-15','recorded-action',row.eligibility);
 expect(prepared.entry.eligibility.academic).toBe(row.eligibility.academic);expect(prepared.entry.firstSignedOn).toBe('2026-07-15');expect(prepared.player.career).toEqual([]);
 const bad={...row.eligibility,residency:'internationalRegion' as const,academic:'unknown' as const};
 expect(()=>prepareUSFirstEntry(s.seed,row.player,row.identity,'2026-07-15','recorded-action',bad)).toThrow();
});
