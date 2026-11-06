/** Synthetic presentation-only evidence. Not an actual simulated season. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USAwardsView} from '../../src/leagues/us/ui/Awards';
import {ServiceTime} from '../../src/leagues/us/ui/ServiceTime';
import {applyLocale} from '../../src/i18n/runtime';
import {getLocale} from '../../src/i18n';
import {createUSIdentity} from '../../src/leagues/us/identity';
import type {USPersonnel} from '../../src/leagues/us/personnel';
import type {USSeasonAwards} from '../../src/leagues/us/award-career';
import {emptyUSPPIBook} from '../../src/leagues/us/prospect-career';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const personnel:USPersonnel={players:{},identities:Object.fromEntries(['one','two','three'].map(id=>[id,createUSIdentity('award-ui',id)])),careers:{},contracts:{},rights:{},reserve40:{}};
const rows=['one','two','three'].map((id,i)=>({id,clubId:'club',rank:i+1,score:6.5-i}));
const league={mvp:rows,rookie:rows,pitcher:rows,titles:[],unresolvedRookies:[]};
const awards:USSeasonAwards={version:1,policy:'WA1',year:2026,leagues:{A:league,B:league},rookieEvidence:{facts:{},estimated:['one'],policy:'bootstrap-service-proxy-45'},firstPlace:{A:{status:'resolved',winner:'club',steps:[]},B:{status:'resolved',winner:'club',steps:[]}}};
const prospects={...emptyUSPPIBook(2026),awards:[{year:2026,clubId:'club',id:'one',war:6.5,otherQualified:['two'],basis:'highest-season-WAR' as const}]};
const history=[{year:2025,days:0,basis:'bootstrapEstimate' as const},{year:2026,days:50,basis:'recorded' as const,awardCredit:{rule:'CBA-Attachment53' as const,days:122,rank:1 as const,league:'A' as const}}];
function Harness(){
 const [,redraw]=useState(0);
 return <main style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><USAwardsView awards={awards} personnel={personnel} prospects={prospects} names={()=>({ko:'콜로라도 타이탄스',en:'Colorado Titans',ja:'コロラド・タイタンズ'}[getLocale()])}/><ServiceTime history={history}/></main>;
}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
