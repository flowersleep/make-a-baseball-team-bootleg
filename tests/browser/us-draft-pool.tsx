/** Synthetic accounting layout fixture, never a played-game or native-save proof. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {USDraftPoolHistory} from '../../src/leagues/us/ui/DraftPoolHistory';
import {usRecruitmentFixture} from '../fixtures/us-recruitment';
import {accountUSDraftPool} from '../../src/leagues/us/draft-pool-accounting';
import {assessUSDraftPool} from '../../src/leagues/us/amateur-rules';
import {recordUSCashAdjustments} from '../../src/leagues/us/cash-ledger';
import {usDraftPoolCashAdjustments} from '../../src/leagues/us/live-draft-pool';
import {applyLocale} from '../../src/i18n/runtime';
import {getLocale} from '../../src/i18n';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
import '../../src/leagues/us/ui/amateur.css';
const s=usRecruitmentFixture(),y=s.recruitment!.years[2026]!;
const clubs=s.clubs.map(c=>({id:c.id,wins:c.id.startsWith('us:')?null:80,losses:c.id.startsWith('us:')?null:82,commercialRevenueUSD:c.id.startsWith('us:')?null:75000000,payee:true,assessment:assessUSDraftPool([{id:'display-slot',round:1,slotUSD:1000000,outcome:'signed',bonusUSD:c.id===s.clubs[0]!.id?1080000:1000000}])}));
const input={seed:s.seed,sourceYear:2026,ordinaryDeadline:'2026-07-27',nextDraftDate:'2027-07-11',clubs};
const initial=accountUSDraftPool({...input,date:'2026-07-29',stage:'initial'}),final=accountUSDraftPool({...input,date:'2027-07-04',stage:'final',initial});
y.poolAccounting=new URLSearchParams(location.search).has('initial')?{initial}:{initial,final};
if(y.poolAccounting.final)s.records!.budget!.cash=recordUSCashAdjustments(s.records!.budget!.cash,usDraftPoolCashAdjustments(final));
function Harness(){const [,redraw]=useState(0);return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><USDraftPoolHistory calendar={s.recruitment!} cash={s.records!.budget!.cash} userClub={s.userClub} names={id=>s.clubs.find(c=>c.id===id)!.names[getLocale()]}/></main>}
applyLocale('ko',false);render(<Harness/>,document.getElementById('app')!);
