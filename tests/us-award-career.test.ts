import {expect,it} from 'vitest';
import {usRookieFactsBeforeYear} from '../src/leagues/us/award-career';
import {developmentClass} from '../src/leagues/us/player-supply';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {USCareerYearRecords} from '../src/leagues/us/annual-career';
it('labels the approved bootstrap proxy and switches to actual active days without turning IL days into rookie days',()=>{
 const p=developmentClass('rookie-evidence',2020,0)[0]!;p.proSince=2020;
 const personnel={players:{[p.id]:p},careers:{[p.id]:{service:[{year:2020,days:0,basis:'bootstrapEstimate'},{year:2021,days:45,basis:'bootstrapEstimate'},{year:2022,days:172,basis:'recorded'}]}}} as unknown as USPersonnel;
 const administration={2022:{[p.id]:{majorActiveDays:0,majorServiceDays:172}}} as unknown as Record<number,USCareerYearRecords>;
 const out=usRookieFactsBeforeYear(personnel,administration,2023);
 expect(out.facts[p.id]).toEqual({atBats:0,pitchingOuts:0,activeDays:45});expect(out.estimated).toEqual([p.id]);expect(p.career).toEqual([]);
 administration[2022]![p.id]!.majorActiveDays=1;
 expect(usRookieFactsBeforeYear(personnel,administration,2023).facts[p.id]!.activeDays).toBe(46);
 delete administration[2022]![p.id]!.majorActiveDays;
 expect(usRookieFactsBeforeYear(personnel,administration,2023).facts[p.id]!.activeDays).toBeNull();
});
