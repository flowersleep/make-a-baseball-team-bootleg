/** Component fixture only; never used to initialize a player's game. */
import {render} from 'preact';
import {useState} from 'preact/hooks';
import {usSeptemberFixture} from '../fixtures/us-september';
import {USSeptemberSelectionView} from '../../src/leagues/us/ui/SeptemberSelection';
import {applyLocale} from '../../src/i18n/runtime';
import '../../src/ui/styles.css';
import '../../src/presentation/fonts.css';
import '../../src/leagues/us/ui/expansion.css';
const {s}=usSeptemberFixture();
function Harness(){
 const [,redraw]=useState(0),[action,setAction]=useState('');
 return <main data-testid="ready" style={{maxWidth:1100,margin:'24px auto',padding:'0 20px'}}><nav class="actions">{(['ko','en','ja'] as const).map(locale=><button data-locale={locale} onClick={()=>{applyLocale(locale,false);redraw(n=>n+1)}}>{locale}</button>)}</nav><output data-testid="action" style={{overflowWrap:'anywhere'}}>{action}</output><USSeptemberSelectionView state={s} busy={false} onSelect={id=>setAction(JSON.stringify({type:'playingMarket',command:{kind:'septemberSelect',id}}))}/></main>;
}
render(<Harness/>,document.getElementById('app')!);
