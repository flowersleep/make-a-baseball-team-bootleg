/** Test-only screen with explicitly synthetic career and contract fixtures. Never a production initializer. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USExpansionDraft} from '../../src/leagues/us/ui/ExpansionDraft';
import {applyLocale} from '../../src/i18n/runtime';
import {createUSClubNames} from '../../src/leagues/us/names';
import {createUSIdentity,applyUSIdentity} from '../../src/leagues/us/identity';
import {developmentClass,assignOrganization} from '../../src/leagues/us/player-supply';
import type {USPersonnel} from '../../src/leagues/us/personnel';
import {startExpansionSession,chooseExpansionOrder,automaticProtection,commitExpansionPick,nextExpansionClub,availableExpansionPlayers} from '../../src/leagues/us/expansion-session';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
const seed='ui-expansion',clubs=createUSClubNames(seed,[{id:'user',league:'A',division:'east',city:{ko:'테스트 A',en:'Test A',ja:'テストA'}},{id:'cpu',league:'B',division:'west',city:{ko:'테스트 B',en:'Test B',ja:'テストB'}}]);
const base=developmentClass(seed,2020,0),org=assignOrganization(base),sample=[...org.MLB,...org.AAA.slice(0,14)].map(id=>base.find(p=>p.id===id)!);
const s:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{user:[],cpu:[]},reserve40:{user:[],cpu:[]}};
for(const c of clubs.slice(0,30)){
 s.rights[c.id]=[];s.reserve40[c.id]=[];
 for(const source of sample){const p=structuredClone(source);p.id=c.id+':'+p.id;const identity=createUSIdentity(seed,p.id);applyUSIdentity(p,identity);p.teamId=c.id;p.status='active';p.contract=null;s.players[p.id]=p;s.identities[p.id]=identity;s.rights[c.id]!.push(p.id);s.reserve40[c.id]!.push(p.id);s.careers[p.id]={signedAge:20,professionalSeasons:[2020,2021,2022,2023,2024,2025],professionalExperienceSeasons:[2025],majorContractStartYears:[2025,2026],service:[{year:2024,days:172,basis:'bootstrapEstimate'},{year:2025,days:172,basis:'recorded'}],hasMajorExperience:true,continuousClubSince:2020};s.contracts[p.id]={clubId:c.id,kind:'major',signedYear:2026,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:850,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};}
}
const first=startExpansionSession(seed,2026,s,clubs.slice(0,30).map(c=>c.id),['user','cpu']);
function Harness(){
 const [state,set]=useState({session:first,personnel:s}),[,redraw]=useState(0),[error,setError]=useState('');
 const run=(fn:()=>typeof state)=>{try{set(fn());setError('')}catch(e){setError(String(e))}};
 (window as unknown as {expansionTest:unknown}).expansionTest={snapshot:()=>JSON.stringify(state),restore:(json:string)=>set(JSON.parse(json)),count:()=>state.session.draft.picks.length};
 return <main style={{maxWidth:1280,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(l=><button data-locale={l} onClick={()=>{applyLocale(l,false);redraw(n=>n+1)}}>{l}</button>)}</nav>{error&&<p role="alert">{error}</p>}<USExpansionDraft {...state} clubs={clubs} userClub="user" busy={false}
 onOrder={choice=>run(()=>({...state,session:chooseExpansionOrder(state.session,'user',choice)}))}
 onProtection={()=>run(()=>({...state,session:automaticProtection(state.session,state.personnel)}))}
 onComputer={()=>run(()=>{if(!state.session.orderChoice)return {...state,session:chooseExpansionOrder(state.session,state.session.coinWinner,'first')};const club=nextExpansionClub(state.session)!;return commitExpansionPick(state.session,state.personnel,club,availableExpansionPlayers(state.session)[0]!.id)})}
 onPick={id=>run(()=>commitExpansionPick(state.session,state.personnel,'user',id))}
 onComplete={()=>setError('Test fixture: production roster completion is tested separately.')}/></main>;
}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
