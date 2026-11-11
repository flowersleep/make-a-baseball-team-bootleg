import {afterEach,expect,it,vi} from 'vitest';
const gate=vi.hoisted(()=>({enabled:true}));vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import {loadSave} from './helpers';
import {setEra} from '../src/league/era';
import {choosePolicies,policyProblem} from '../src/league/club-policies';
import {policyEffect,validPolicies} from '../src/league/club-policy-effects';
import {checkClubEvent,answerClubEvent,validClubEvents} from '../src/league/club-events';
import {eventTicketShare} from '../src/league/club-event-effects';
import {earnExhibit,displayExhibits,museumAttendance,museumSeason,museumSlots,validMuseum} from '../src/league/club-museum';
import {recordMentor,clubRelations,tradeRelations} from '../src/league/club-relations';
import {observeReel,closeReel,validReel} from '../src/league/club-reel';
import {deadlineDate,prepareDeadline,advanceDeadline,finishDeadline,skippedDeadlineDates} from '../src/league/club-deadline';
import {campusGrowth} from '../src/league/club-growth';
import {campusNewUpkeep,syncCampus} from '../src/league/club-campus';
import {rules} from '../src/rules/profile';
import {clubStanding} from '../src/league/club-standing';
import {stateProblem} from '../src/save/check';
import {archiveManagedClub,validManagedClubs} from '../src/league/club-takeover';
import {requestDeadlineRound} from '../src/league/club-deadline';
import {BOARD_EVENTS} from '../src/content/systems/systems';
import type {PlayEvent} from '../src/league/engine/types';
import type {StoredBox} from '../src/league/boxscore';
const state=()=>{const s=loadSave('2.0.83');setEra(s);s.phase='offseason';s.user!.settings.scenario=null;s.user!.firstTeamYear=s.year-2;return s;};
afterEach(()=>{gate.enabled=true;setEra(null);vi.restoreAllMocks();});
it('rejects a malformed optional ticket record without throwing during save validation',()=>{
 expect(validClubEvents({records:[],ticket:null})).toBe(false);
 expect(validClubEvents({records:[],ticket:{year:2027,share:.06}})).toBe(true);
});
it('leaves optional state and effects absent when disabled',()=>{
 const s=state();gate.enabled=false;const before=JSON.stringify(s);checkClubEvent(s,`${s.year}-11-01`);earnExhibit(s,'firstTitle',`${s.year}-11-01`,s.user!.teamId);recordMentor(s,'a','b',`${s.year}-05-01`);prepareDeadline(s);closeReel(s);
 expect(JSON.stringify(s)).toBe(before);expect(policyEffect(s,'attendance')).toBe(0);expect(museumAttendance(s)).toBe(0);
});
it('allows three distinct policies, requires facilities and charges a season change once',()=>{
 const s=state();expect(policyProblem(s,['dataBall'])).toBe('needs');expect(validPolicies(['winNow','winNow'])).toBe(false);expect(validPolicies(['austerity','winNow','fanFirst','youthFirst'])).toBe(false);
 choosePolicies(s,['winNow','fanFirst']);const trust=s.user!.trust;s.phase='regular';s.user!.trust=60;choosePolicies(s,['fanFirst']);expect(s.user!.trust).toBe(52);choosePolicies(s,['fanFirst']);expect(s.user!.trust).toBe(52);expect(policyProblem(s,['winNow'])).toBe('winter');
 s.phase='offseason';choosePolicies(s,[]);expect(s.user!.trust).toBe(52);expect(trust).toBeDefined();
});
it('disallows independent in-season swaps and never applies owner pressure',()=>{
 const s=state();s.user!.independent=s.year;choosePolicies(s,['youthFirst']);expect(policyEffect(s,'boardPressure')).toBe(0);s.phase='regular';expect(policyProblem(s,['winNow'])).toBe('winter');expect(policyProblem(s,['youthFirst'])).toBeNull();
});
it('keeps policy effects on the managed club and preserves the existing growth ceiling exception',()=>{
 const s=state(),p=Object.values(s.players).find(p=>p.teamId===s.user!.teamId)!;p.birthday=`${s.year-22}-01-01`;choosePolicies(s,['youthFirst']);expect(policyEffect(s,'growth.young','other')).toBe(0);expect(campusGrowth(s,p,s.year,'contact',.29)).toBe(.29);
 expect(campusGrowth(s,p,s.year,'contact',.1)).toBeCloseTo(.15);choosePolicies(s,['winNow']);expect(campusGrowth(s,p,s.year,'contact',.1)).toBeCloseTo(.07);
});
it('keeps land rent outside a facility policy discount',()=>{
 const s=state();syncCampus(s);const c=s.user!.campus!;c.placements=[];c.leases=[{cell:`${c.sites[0]!.id}:0,0`,from:s.year}];const before=campusNewUpkeep(s);expect(before.ballpark).toBeGreaterThan(0);choosePolicies(s,['austerity']);expect(campusNewUpkeep(s)).toEqual(before);
});
it('generates one deterministic optional event per phase and quietly expires it',()=>{
 const s=state(),clone=structuredClone(s),date=`${s.year}-11-01`;checkClubEvent(s,date);checkClubEvent(clone,date);expect(s.user!.clubEvents).toEqual(clone.user!.clubEvents);const id=s.user!.clubEvents!.pending!.id;
 checkClubEvent(s,`${s.year}-11-02`);expect(s.user!.clubEvents!.pending!.id).toBe(id);s.phase='regular';checkClubEvent(s,`${s.year}-04-01`);expect(s.user!.clubEvents!.records[0]!.expired).toBe(true);expect(s.user!.clubEvents!.pending!.id).not.toBe(id);expect(validClubEvents(s.user!.clubEvents)).toBe(true);
});
it('never gives independent clubs an owner card or changes their owner trust',()=>{
 const s=state();s.user!.independent=s.year;checkClubEvent(s,`${s.year}-11-01`);const id=s.user!.clubEvents!.pending!.id;expect(BOARD_EVENTS.find(e=>e.id===id)!.owner).toBe(false);const trust=s.user!.trust;answerClubEvent(s,id,0);expect(s.user!.trust).toBe(trust);expect(()=>answerClubEvent(s,id,0)).toThrow();
});
it('uses the existing fan/industry meters and records the ticket card only for the next season',()=>{
 const s=state();s.user!.clubEvents={records:[],pending:{id:'ticketPrice',year:s.year,phase:'winter',date:`${s.year}-11-01`}};const before=clubStanding(s);answerClubEvent(s,'ticketPrice',0);expect(clubStanding(s).fans).toBeLessThanOrEqual(before.fans);expect(eventTicketShare(s)).toBe(0);s.year++;expect(eventTicketShare(s)).toBe(.06);s.year++;expect(eventTicketShare(s)).toBe(0);
});
it('records a club milestone only once and does not steal another club record',()=>{
 const s=state(),date=`${s.year}-06-01`;earnExhibit(s,'cycleBat',date,'other','a');expect(s.user!.museum).toBeUndefined();earnExhibit(s,'cycleBat',date,s.user!.teamId,'b');earnExhibit(s,'cycleBat',date,s.user!.teamId,'b');expect(s.user!.museum!.earned).toHaveLength(1);expect(museumAttendance(s)).toBe(0);expect(()=>displayExhibits(s,['cycleBat'])).toThrow();
 syncCampus(s);s.user!.campus!.placements.push({building:'museum',site:'stadium',x:0,y:0,rot:0,level:1,readyIn:s.year} as never);expect(museumSlots(s)).toBe(8);displayExhibits(s,['cycleBat']);expect(museumAttendance(s)).toBe(.004);expect(museumAttendance(s,'other')).toBe(0);expect(validMuseum(s.user!.museum)).toBe(true);
});
it('backfills actual club titles rather than personal GM achievements',()=>{
 const s=state();s.history=[{...s.history.at(-1)!,year:s.year,champion:'other'}];s.user!.achievements=[{id:'champion',year:s.year}];museumSeason(s);expect(s.user!.museum?.earned.some(e=>e.id==='firstTitle')??false).toBe(false);s.history[0]!.champion=s.user!.teamId;museumSeason(s);expect(s.user!.museum!.earned.some(e=>e.id==='firstTitle')).toBe(true);
});
it('builds relationships from actual family and mentor IDs and counts each shared year once',()=>{
 const s=state(),ps=Object.values(s.players).filter(p=>p.teamId===s.user!.teamId).slice(0,2),[a,b]=ps;const c=a!.career[0]!;
 for(const p of ps)p.career=Array.from({length:4},(_,i)=>[{...c,year:2020+i,teamId:s.user!.teamId},{...c,year:2020+i,teamId:s.user!.teamId,level:'futures'}]).flat() as typeof p.career;
 recordMentor(s,a!.id,b!.id,`${s.year}-05-01`);recordMentor(s,a!.id,b!.id,`${s.year}-06-01`);expect(s.mentors).toHaveLength(1);
 const edges=clubRelations(s).filter(e=>[e.a,e.b].includes(a!.id)&&[e.a,e.b].includes(b!.id));expect(edges.some(e=>e.tie==='mentor')).toBe(true);expect(edges.some(e=>e.tie==='teammate')).toBe(true);expect(edges.some(e=>e.tie==='friend')).toBe(false);expect(tradeRelations(s,[a!.id])[0]!.impact).toBeLessThan(0);
});
it('keeps five real moments, does not fabricate WPA or trace, and closes the season once',()=>{
 const s=state();s.phase='regular';const team=s.user!.teamId,box:StoredBox={id:'reel-1',date:`${s.year}-05-01`,home:team,away:'other',innings:9,line:[[0],[6]],rhe:[[0,0,0],[6,6,0]],bat:[[],[]],pit:[[],[]]};
 const log:PlayEvent[]=Array.from({length:6},(_,i)=>({k:'pa',i:i+1,top:false,b:'b',p:'p',res:'HR',runs:1,rbi:1,outs:0,bases:[false,false,false],score:[0,i+1]}));observeReel(s,box,log);expect(s.user!.reelWork!.moments).toHaveLength(5);expect(s.user!.reelWork!.moments.every(m=>m.wpa===undefined&&m.event.trace===undefined)).toBe(true);expect(s.user!.reelWork!.games[box.id]!.log).toEqual(log);closeReel(s);expect(s.user!.reelWork).toBeUndefined();expect(validReel(s.user!.reel)).toBe(true);const saved=JSON.stringify(s.user!.reel);closeReel(s);expect(JSON.stringify(s.user!.reel)).toBe(saved);
});
it('offers four optional rounds within the unchanged league deadline and resumes after reload',()=>{
 const s=state();s.phase='regular';s.pending=null;const d=`${s.year}-${rules().trade.deadline}`;s.next=0;s.schedule=[{...s.schedule[0]!,date:d}];expect(deadlineDate(s)).toBe(true);prepareDeadline(s);expect(s.user!.deadline!.round).toBe(1);advanceDeadline(s);expect(s.user!.deadline!.round).toBe(2);const clone=structuredClone(s);finishDeadline(s);finishDeadline(clone);expect(s.user!.deadline).toEqual(clone.user!.deadline);expect(s.user!.deadline!.round).toBe(4);expect(s.transactions).toEqual(clone.transactions);s.schedule[0]!.date=`${s.year}-08-15`;expect(deadlineDate(s)).toBe(false);
});
it('rejects malformed optional content in a save',()=>{
 const s=state();s.user!.policies=['unknown'];expect(stateProblem(s)).not.toBeNull();delete s.user!.policies;s.user!.museum={earned:[],display:['unknown']};expect(stateProblem(s)).not.toBeNull();delete s.user!.museum;expect(stateProblem(s)).toBeNull();
});

it('runs all twelve deadline rounds even when the last day has no game',()=>{
 const s=state();s.phase='regular';s.pending=null;delete s.profileCalendar;const end=`${s.year}-${rules().trade.deadline}`,first=new Date(Date.parse(end)-2*86400000).toISOString().slice(0,10),next=new Date(Date.parse(end)+86400000).toISOString().slice(0,10);
 s.next=0;s.schedule=[{...s.schedule[0]!,date:first}];finishDeadline(s,first);expect(s.user!.deadline!.clock).toBe(4);s.schedule[0]!.date=next;skippedDeadlineDates(s,next);expect(s.user!.deadline).toEqual({date:end,round:4,clock:12});const before=JSON.stringify(s);skippedDeadlineDates(s,next);expect(JSON.stringify(s)).toBe(before);
});
it('keeps operating records with the former club and validates their archive',()=>{
 const s=state();choosePolicies(s,['austerity']);earnExhibit(s,'cycleBat',String(s.year),s.user!.teamId);archiveManagedClub(s);
 const saved=s.managedClubs![s.user!.teamId]!.operations;expect(saved.policies).toEqual(['austerity']);expect(saved.museum!.earned[0]!.id).toBe('cycleBat');expect(validManagedClubs(s.managedClubs,s.teams)).toBe(true);
 saved.policies=['unknown'];expect(validManagedClubs(s.managedClubs,s.teams)).toBe(false);expect(stateProblem(s)).not.toBeNull();
});
it('opens the next market date instead of advancing a stale saved round',()=>{
 const s=state();s.phase='regular';s.pending=null;delete s.profileCalendar;const date=`${s.year}-${rules().trade.deadline}`,prior=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
 s.next=0;s.schedule=[{...s.schedule[0]!,date}];s.scores=[{...s.scores[0]!,date:prior}];s.user!.deadline={date:prior,round:4,clock:8};requestDeadlineRound(s);expect(s.user!.deadline).toEqual({date,round:1,clock:9});
});
