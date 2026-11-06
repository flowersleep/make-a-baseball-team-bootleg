/** Large audit snapshots use the same codec as native saves, without one giant string. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {encodeJSONParts,decodeJSONParts} from '../desktop/json-parts.mjs';
export function writeAuditParts(path:string,value:unknown){
 const bundle=encodeJSONParts(value),hash=createHash('sha256'),fd=fs.openSync(path,'w');let bytes=0;
 const write=(text:string)=>{const b=Buffer.from(text);fs.writeSync(fd,b);hash.update(b);bytes+=b.length};
 try{write('{"version":1,"parts":[');for(const [i,p] of bundle.parts.entries()){if(i)write(',');write(JSON.stringify(p))}write(']}\n');fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 return {bytes,sha256:hash.digest('hex'),parts:bundle.parts.length,restored:decodeJSONParts(bundle)};
}
