/** Explicitly synthetic UI verification saves. Never shipped or used to start a new game. */
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {usRegularFixture,usExpansionFixture,usQualificationFixture} from '../tests/fixtures/us-game';
import {makeUSSave} from '../src/leagues/us/save';
const out=resolve('../audits/us-ui-fixtures');await mkdir(out,{recursive:true});
for(const [name,state] of [['regular',usRegularFixture()],['expansion',usExpansionFixture()],['qualification',usQualificationFixture()]] as const)
 await writeFile(resolve(out,name+'.json'),JSON.stringify({...makeUSSave(state),slotMeta:{name:'SYNTHETIC '+name}}));
console.log(out);
