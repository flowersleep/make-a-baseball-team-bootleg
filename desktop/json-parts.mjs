/** JSON-compatible tree chunks avoid V8's single-string ceiling. Each subtree is
 * ordinary JSON; structural records reference only earlier, uniquely owned parts.
 * No compression, dropping or simulation migration occurs in this codec. */
const omitted=v=>v===undefined||typeof v==='function'||typeof v==='symbol';
const plain=v=>v===null||typeof v!=='object'||Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null||Array.isArray(v);
function fits(value,budget,ancestors=new Set()){
 if(omitted(value))return 4;
 if(typeof value==='string')return value.length*6+2;
 if(typeof value==='number')return 32;
 if(typeof value==='boolean'||value===null)return 5;
 if(typeof value==='bigint'||!plain(value)||ancestors.has(value))throw new TypeError('Non-JSON save value');
 ancestors.add(value);let total=2;
 for(const [key,v] of Array.isArray(value)?value.entries():Object.entries(value)){
  if(!Array.isArray(value)&&omitted(v))continue;
  total+=(Array.isArray(value)?0:key.length*6+3)+fits(v,budget-total,ancestors)+1;
  if(total>budget)break;
 }
 ancestors.delete(value);return total;
}
export function encodeJSONParts(value,budget=4*1024*1024){
 if(!Number.isSafeInteger(budget)||budget<128||budget>32*1024*1024||omitted(value))throw new TypeError('Invalid JSON chunk budget');
 const parts=[],ancestors=new Set();
 const append=record=>{const text=JSON.stringify(record);if(text.length>32*1024*1024)throw new RangeError('Individual save value too large');parts.push(text);return parts.length-1};
 const visit=v=>{
  if(omitted(v))v=null;
  if(!plain(v)||typeof v==='bigint'||v&&typeof v==='object'&&ancestors.has(v))throw new TypeError('Non-JSON save value');
  if(fits(v,budget)<=budget||v===null||typeof v!=='object'){
   return append({kind:'value',value:v});
  }
  ancestors.add(v);
  const array=Array.isArray(v),blocks=[];let group=array?[]:{},size=2,count=0;
  const flush=()=>{if(count)blocks.push(append({kind:'value',value:group}));group=array?[]:{};size=2;count=0};
  for(const [key,raw] of array?v.entries():Object.entries(v)){
   if(!array&&omitted(raw))continue;const x=omitted(raw)?null:raw;
   const amount=(array?0:key.length*6+3)+fits(x,budget)+1;
   if(amount+2>budget){flush();const ref=visit(x);blocks.push(append(array?{kind:'array',items:[ref]}:{kind:'object',entries:[[key,ref]]}));continue}
   if(size+amount>budget)flush();
   if(array)group.push(x);else Object.defineProperty(group,key,{value:x,enumerable:true,writable:true,configurable:true});size+=amount;count++;
  }
  flush();ancestors.delete(v);return append({kind:array?'arrayBlocks':'objectBlocks',blocks});
 };
 visit(value);return {version:1,parts};
}
export function createJSONPartsDecoder(){
 let count=0,finished=false;
 const values=[],used=new Set();
 const take=(index,before)=>{
  if(!Number.isSafeInteger(index)||index<0||index>=before||used.has(index))throw new TypeError('Invalid JSON part reference');
  used.add(index);const value=values[index];values[index]=undefined;return value;
 };
 return {push(text){
  if(finished)throw new TypeError('JSON decoder already finished');
  const i=count++;
  if(typeof text!=='string'||text.length>32*1024*1024)throw new TypeError('Invalid JSON part');
  const r=JSON.parse(text);let v;
  if(r?.kind==='value'&&Object.hasOwn(r,'value')&&Object.keys(r).length===2)v=r.value;
  else if(r?.kind==='array'&&Array.isArray(r.items)&&Object.keys(r).length===2)v=r.items.map(index=>take(index,i));
  else if(r?.kind==='object'&&Array.isArray(r.entries)&&Object.keys(r).length===2){
   v={};for(const e of r.entries){if(!Array.isArray(e)||e.length!==2||typeof e[0]!=='string'||Object.hasOwn(v,e[0]))throw new TypeError('Invalid JSON object part');Object.defineProperty(v,e[0],{value:take(e[1],i),enumerable:true,writable:true,configurable:true});}
  }else if((r?.kind==='arrayBlocks'||r?.kind==='objectBlocks')&&Array.isArray(r.blocks)&&Object.keys(r).length===2){
   const array=r.kind==='arrayBlocks';v=array?[]:{};
   for(const index of r.blocks){const block=take(index,i);if(array){if(!Array.isArray(block))throw new TypeError('Invalid array block');for(const x of block)v.push(x)}
    else{if(!block||Array.isArray(block)||typeof block!=='object')throw new TypeError('Invalid object block');for(const [key,x] of Object.entries(block)){if(Object.hasOwn(v,key))throw new TypeError('Duplicate object key');Object.defineProperty(v,key,{value:x,enumerable:true,writable:true,configurable:true})}}
   }
  }else throw new TypeError('Invalid JSON part kind');
  values.push(v);
 },finish(){
  if(finished||!count||used.size!==count-1)throw new TypeError('Unreachable JSON part');
  finished=true;return values.at(-1);
 }};
}
export function decodeJSONParts(bundle){
 if(!bundle||bundle.version!==1||!Array.isArray(bundle.parts)||!bundle.parts.length)throw new TypeError('Invalid JSON parts');
 const decoder=createJSONPartsDecoder();for(const text of bundle.parts)decoder.push(text);return decoder.finish();
}
