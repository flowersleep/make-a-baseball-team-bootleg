import type {USSeason} from './season';
import {qualifyUSLeague,type USQualification} from './tiebreak';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export interface USQualificationSnapshot {
 rules:'2026+multiway-draw-v1';secondHalfStart:string;
 leagues:[Extract<USQualification,{status:'resolved'}>,Extract<USQualification,{status:'resolved'}>];
}
/** Draw seed, candidates and winning identity are part of the same snapshot as the resolved seeds. */
export function calculateUSQualification(s:Pick<USSeason,'seed'|'year'|'clubs'|'scores'|'next'|'schedule'|'majorParticipants'>,secondHalfStart:string):USQualificationSnapshot {
 if(s.next!==s.schedule.length||!validISODate(secondHalfStart)||Number(secondHalfStart.slice(0,4))!==s.year)throw new USRuleError('calendar');
 const context={clubs:s.clubs.filter(c=>!s.majorParticipants||s.majorParticipants.includes(c.id)),scores:s.scores,drawSeed:s.seed,secondHalfStart};
 const a=qualifyUSLeague('A',context),b=qualifyUSLeague('B',context);
 if(a.status!=='resolved'||b.status!=='resolved')throw new USRuleError('calendar');
 return {rules:'2026+multiway-draw-v1',secondHalfStart,leagues:[a,b]};
}
export function captureUSQualification(s:USSeason,secondHalfStart:string):USQualificationSnapshot {
 if(s.qualification){if(s.qualification.secondHalfStart!==secondHalfStart)throw new USRuleError('calendar');return s.qualification;}
 const result=calculateUSQualification(s,secondHalfStart);s.qualification=result;return result;
}
