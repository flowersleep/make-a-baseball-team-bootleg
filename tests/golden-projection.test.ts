import {it,expect} from 'vitest';
import {sourceSimulationJSON} from './golden';
it('excludes only newly added v1 observation metadata on play events, preserving every original result field',()=>{
 const event={k:'pa',i:1,b:'b',p:'p',res:'1B',score:[1,0],trace:{version:1,play:{}}};
 const text=sourceSimulationJSON({log:[event],another:{trace:{version:1}},future:{k:'pa',trace:{version:2}}});
 expect(JSON.parse(text)).toEqual({log:[{k:'pa',i:1,b:'b',p:'p',res:'1B',score:[1,0]}],another:{trace:{version:1}},future:{k:'pa',trace:{version:2}}});
 expect(sourceSimulationJSON({...event,res:'OUT'})).not.toBe(sourceSimulationJSON(event));
});
