import {beforeAll,it,expect} from 'vitest';
import {developmentClass,selectOrganizationAdditions,assignOrganization} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {validatePersonnel,type USPersonnel} from '../src/leagues/us/personnel';
import {startExpansionSession,chooseExpansionOrder,expansionOrder,nextExpansionClub,automaticProtection,availableExpansionPlayers,commitExpansionPick} from '../src/leagues/us/expansion-session';
import {finishExpansionRosters,type DevelopmentSigning} from '../src/leagues/us/expansion-rosters';
import {isPitcher} from '../src/league/players';
const clubs=Array.from({length:30},(_,i)=>'club'+i);
let initial:USPersonnel;
const terms={kind:'minor' as const,signedYear:2026,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:850,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};
beforeAll(()=>{
  // Synthetic fixture terms/ages test transfer mechanics, not production salary or career initialization.
  const pool=selectOrganizationAdditions([],developmentClass('expansion-test',2020,0));
  const s:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{user:[],cpu:[]},reserve40:{user:[],cpu:[]}};
  for(const club of clubs){
    const players=pool.map(source=>{const p=structuredClone(source);p.id=club+':'+p.id;p.teamId=club;p.status='active';p.contract=null;const identity=createUSIdentity('expansion-test',p.id);applyUSIdentity(p,identity);s.identities[p.id]=identity;return p;});
    const org=assignOrganization(players);s.rights[club]=players.map(p=>p.id);s.reserve40[club]=[...org.MLB,...org.AAA.slice(0,14)];
    for(const p of players){s.players[p.id]=p;s.careers[p.id]={signedAge:20,professionalSeasons:[2020,2021,2022,2023,2024,2025],professionalExperienceSeasons:[2025],majorContractStartYears:[2025,2026],service:[{year:2025,days:172,basis:'recorded'}],hasMajorExperience:true,continuousClubSince:2020};s.contracts[p.id]={...terms,clubId:club,kind:s.reserve40[club]!.includes(p.id)?'major':'minor'};}
  }
  validatePersonnel(s);initial=s;
});
it('persists the coin choice and exact 15/15/5 order, refusing the wrong actor and a second choice',()=>{
  let session=startExpansionSession('expansion-test',2026,initial,clubs,['user','cpu']);
  expect(()=>chooseExpansionOrder(session,session.coinWinner==='user'?'cpu':'user','first')).toThrow();
  session=chooseExpansionOrder(session,session.coinWinner,'secondAndThird');
  const first=expansionOrder(session,0);expect(first[1]).toBe(session.coinWinner);expect(first[2]).toBe(session.coinWinner);expect(first[0]).not.toBe(session.coinWinner);
  for(const round of [0,1,2] as const){const order=expansionOrder(session,round);for(const club of ['user','cpu'])expect(order.filter(id=>id===club)).toHaveLength(round===2?5:15);if(round)expect(order[0]).toBe(session.coinWinner);}
  expect(expansionOrder(JSON.parse(JSON.stringify(session)),0)).toEqual(first);
  expect(()=>chooseExpansionOrder(session,session.coinWinner,'first')).toThrow();
});
it('moves 70 complete player records, preserves 35 reserve rights and fills 32 viable organizations atomically',()=>{
  let personnel=initial,session=startExpansionSession('complete-expansion',2026,personnel,clubs,['user','cpu']);
  session=chooseExpansionOrder(session,session.coinWinner,'first');
  const incoming:Record<string,string[]>={user:[],cpu:[]};
  while(session.draft.phase!=='complete'){
    if(session.draft.phase==='protection')session=automaticProtection(session,personnel);
    const club=nextExpansionClub(session)!;
    const count=incoming[club]!.length,wantPitch=count%2===0;
    const candidate=availableExpansionPlayers(session).find(p=>isPitcher(personnel.players[p.id]!)===wantPitch)!;
    const before=JSON.stringify([session,personnel.rights,personnel.reserve40]);
    expect(()=>commitExpansionPick(session,personnel,club==='user'?'cpu':'user',candidate.id)).toThrow();
    expect(JSON.stringify([session,personnel.rights,personnel.reserve40])).toBe(before);
    const previous=personnel.contracts[candidate.id]!,career=personnel.careers[candidate.id]!;
    ({session,personnel}=commitExpansionPick(session,personnel,club,candidate.id));
    incoming[club]!.push(candidate.id);
    expect(personnel.players[candidate.id]!.teamId).toBe(club);
    expect(personnel.contracts[candidate.id]!.salaries).toEqual(previous.salaries);
    expect(personnel.careers[candidate.id]!.service).toEqual(career.service);
    expect(personnel.rights[candidate.clubId]).not.toContain(candidate.id);
    if(session.draft.picks.length===31){session=JSON.parse(JSON.stringify(session));personnel=JSON.parse(JSON.stringify(personnel));}
  }
  for(const club of ['user','cpu'])expect(personnel.reserve40[club]).toEqual(incoming[club]);
  const pool=[...developmentClass('expansion-supply',2025,1),...developmentClass('expansion-supply',2025,2)];
  const supply:DevelopmentSigning[]=pool.map(player=>({player,identity:createUSIdentity('expansion-supply',player.id),career:{signedAge:20,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[],hasMajorExperience:false,continuousClubSince:2026},contract:terms}));
  const originalState=JSON.stringify(personnel);
  expect(()=>finishExpansionRosters(session,personnel,supply.slice(0,1))).toThrow();
  expect(JSON.stringify(personnel)).toBe(originalState);
  const completed=finishExpansionRosters(session,personnel,supply);
  const ids=Object.values(completed.personnel.rights).flat();expect(ids).toHaveLength(5600);expect(new Set(ids).size).toBe(5600);
  for(const club of [...clubs,'user','cpu']){
    expect(completed.personnel.rights[club]).toHaveLength(175);expect(completed.personnel.reserve40[club]).toHaveLength(40);
    expect(Object.values(completed.organizations[club]!).map(level=>level.length)).toEqual([26,28,28,30,30,33]);
    for(const level of Object.values(completed.organizations[club]!))expect(level.filter(id=>completed.personnel.players[id]!.position==='C').length).toBeGreaterThanOrEqual(2);
    expect(completed.organizations[club]!.MLB.every(id=>completed.personnel.reserve40[club]!.includes(id))).toBe(true);
  }
  for(const club of ['user','cpu'])for(const id of incoming[club]!)expect(completed.personnel.reserve40[club]).toContain(id);
  expect(ids.filter(id=>!initial.players[id])).toHaveLength(350);
  validatePersonnel(completed.personnel);
  expect(JSON.stringify(personnel)).toBe(originalState);
},120000);
