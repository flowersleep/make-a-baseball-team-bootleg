import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeJSONParts,decodeJSONParts} from './json-parts.mjs';
test('preserves JSON semantics, ordering, Unicode and prototype-looking keys through independent chunks',()=>{
 const value={seed:'한글・日本語',array:[undefined,NaN,Infinity,-0,...Array.from({length:100},(_,i)=>({i,label:'가'.repeat(10),none:undefined}))],nested:JSON.parse('{"__proto__":{"safe":1},"constructor":2}')};
 const parts=encodeJSONParts(value,128);assert.ok(parts.parts.length>100);
 assert.equal(JSON.stringify(decodeJSONParts(parts)),JSON.stringify(value));assert.equal({}.safe,undefined);
});
test('rejects cycles, invalid references, unused pieces and arbitrary object serialization',()=>{
 const a={};a.self=a;assert.throws(()=>encodeJSONParts(a,128));assert.throws(()=>encodeJSONParts({date:new Date()}));
 for(const parts of [[JSON.stringify({kind:'array',items:[0]})],[JSON.stringify({kind:'value',value:1}),JSON.stringify({kind:'array',items:[0,0]})],[JSON.stringify({kind:'value',value:1}),JSON.stringify({kind:'value',value:2})]])assert.throws(()=>decodeJSONParts({version:1,parts}));
});
