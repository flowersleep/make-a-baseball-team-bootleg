/** Small signed-integer matrices for optional observational data. No compression library, RNG or locale state.
 * Rows are length-prefixed varints, then URL-safe base64. Versioning belongs to the containing v:1 record. */
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function packRows(rows:readonly (readonly number[])[]):string {
  const bytes:number[]=[];
  const put=(n:number)=>{if(!Number.isSafeInteger(n)||n<0||n>0xffffffff)throw Error('Invalid observation integer');
    do {const next=Math.floor(n/128);bytes.push(n%128|(next?128:0));n=next;}while(n);};
  put(rows.length);
  for(const row of rows){put(row.length);for(const n of row)put(n>=0?n*2:-n*2-1);}
  let out='';for(let i=0;i<bytes.length;i+=3){const a=bytes[i]!,b=bytes[i+1],c=bytes[i+2];
    out+=alphabet[a>>2]!+alphabet[((a&3)<<4)|((b??0)>>4)]!;
    if(b!==undefined)out+=alphabet[((b&15)<<2)|((c??0)>>6)];
    if(c!==undefined)out+=alphabet[c&63];
  }return out;
}
export function unpackRows(text:string,maxValues=100000):number[][] {
  if(typeof text!=='string'||text.length>maxValues*8+16||!/^[A-Za-z0-9_-]+$/.test(text)||text.length%4===1)throw Error('Invalid observation encoding');
  const bytes:number[]=[];let bits=0,buffer=0;
  for(const char of text){buffer=(buffer<<6)|alphabet.indexOf(char);bits+=6;if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);}}
  let at=0,values=0;
  const get=()=>{let n=0,scale=1;for(let i=0;i<5;i++){const byte=bytes[at++];if(byte===undefined)throw Error('Truncated observation');n+=(byte&127)*scale;
    if(!(byte&128)){if(n>0xffffffff)throw Error('Observation overflow');return n;}scale*=128;}throw Error('Observation varint overflow');};
  const count=get();if(count>maxValues)throw Error('Too many observation rows');const rows:number[][]=[];
  for(let i=0;i<count;i++){const len=get();values+=len;if(values>maxValues)throw Error('Too many observation values');const row:number[]=[];
    for(let j=0;j<len;j++){const n=get();row.push(n%2?-(n+1)/2:n/2);}rows.push(row);}
  if(at!==bytes.length)throw Error('Trailing observation bytes');return rows;
}
