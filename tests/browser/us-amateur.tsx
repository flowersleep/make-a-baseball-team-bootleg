/** Test-only synthetic session; production data is not generated from this harness. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USAmateurDraft} from '../../src/leagues/us/ui/AmateurDraft';
import {applyLocale} from '../../src/i18n/runtime';
import {getLocale,t} from '../../src/i18n';
import {developmentClass} from '../../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../../src/leagues/us/identity';
import {createUSEntryEligibility,entryQualificationsMet} from '../../src/leagues/us/entry-eligibility';
import {draftContracts} from '../../src/draftroom';
import {usAmateurSlotUSD} from '../../src/leagues/us/amateur-slots';
import {createUSAmateurDraft,pickUSAmateur,offerUSAmateurBonus,finalizeUSAmateurSigning,nextUSAmateurDraftSlot,chooseUSAmateurProspect,expireUSAmateurNegotiations,type USAmateurProspect,type USAmateurDraftSlot} from '../../src/leagues/us/draft-session';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
const seed='amateur-ui',year=2026,date='2026-07-11';
const slots:USAmateurDraftSlot[]=Array.from({length:8},(_,i)=>({id:`ui-slot-${i}`,clubId:i%2?'cpu':'user',round:i+1,overall:i+1,kind:'standard',slotUSD:usAmateurSlotUSD(i+1,i+1),date:i<4?date:'2026-07-12'}));
const prospects:USAmateurProspect[]=developmentClass(seed,year,0).flatMap(player=>{
 const identity=createUSIdentity(seed,player.id),eligibility=createUSEntryEligibility(seed,player,identity,date),negotiationIntent=player.amateur.intent;
 if(eligibility.residency!=='draftRegion'||!entryQualificationsMet(eligibility,player.birthday))return [];
 applyUSIdentity(player,identity);
 return [{player,identity,eligibility,negotiationIntent,askUSD:'assignedSlot' as const,lateRoundAskUSD:150000,signingDeadline:'2026-07-27',unsignedCompensationEligible:true}];
}).slice(0,40);
const accepted=prospects.find(p=>draftContracts.respond({id:p.player.id,intent:p.negotiationIntent??null},slots[0]!.slotUSD,slots[0]!.slotUSD,'normal',false,`${seed}|us-amateur-bonus|2026|user`).result==='signed')!;
const initial=createUSAmateurDraft({seed,year,clubs:['user','cpu'],slots,prospects,openedOn:date,ordinaryDeadline:'2026-07-27',negotiationUnitUSD:1});
function Harness(){
 const [session,set]=useState(initial),[currentDate,setDate]=useState(date),[ownedCount,setOwned]=useState(174),[cash,setCash]=useState(50_000_000),[,redraw]=useState(0),[error,setError]=useState('');
 const run=(action:()=>void)=>{try{action();setError('')}catch(e){setError(String(e))}};
 (window as unknown as {amateurTest:unknown}).amateurTest={snapshot:()=>JSON.stringify(session),acceptedId:accepted.player.id,name:()=>accepted.identity.names[getLocale()],count:()=>session.next,owned:()=>ownedCount,cash:()=>cash,setOwned,setCash,
  labels:()=>({title:t('port.us.amateur.title'),search:t('port.us.amateur.search'),details:t('port.us.amateur.details'),pick:t('port.us.amateur.pick'),submit:t('port.us.amateur.submit'),sign:t('port.us.amateur.sign'),noRoom:t('port.us.amateur.noRoom'),noCash:t('port.us.amateur.noCash')}),
 };
 return <main style={{maxWidth:1280,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav>{error&&<p role="alert">{error}</p>}<USAmateurDraft session={session} userClub="user" names={id=>id==='user'?{ko:'사용자 팀',en:'User club',ja:'ユーザー球団'}[getLocale()]:{ko:'컴퓨터 팀',en:'Computer club',ja:'コンピューター球団'}[getLocale()]} busy={false} currentDate={currentDate} ownedCount={ownedCount} maximumOwned={175} availableCashUSD={cash}
 onPick={id=>run(()=>set(pickUSAmateur(session,'user',id,currentDate)))}
 onOffer={(id,amount)=>run(()=>set(offerUSAmateurBonus(session,'user',id,amount,currentDate,'normal')))}
 onSign={id=>run(()=>{const result=finalizeUSAmateurSigning(session,'user',id,currentDate,{availableCashUSD:cash,ownedCount,maximumOwned:175,level:'Rookie'});set(result.session);setOwned(ownedCount+1);setCash(cash-result.signing.bonusUSD)})}
 onAdvance={()=>run(()=>{const next=nextUSAmateurDraftSlot(session);if(next&&next.date>currentDate)setDate(next.date);else if(next)set(pickUSAmateur(session,next.clubId,chooseUSAmateurProspect(session),currentDate));else {setDate('2026-07-28');set(expireUSAmateurNegotiations(session,'2026-07-28'))}})}/></main>;
}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
