/** Fixed-width bit rows for a bounded versioned packet. No browser/Node dependency. */
const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function packBits(rows:readonly number[][],schema:readonly number[],tail?:readonly number[]):string {
 let bits=0,value=0,out='';
 const put=(n:number,width:number)=>{if(!Number.isSafeInteger(n)||n<0||n>=2**width)throw Error(`Observation outside ${width}-bit range: ${n}`);
  for(let shift=width-1;shift>=0;shift--){value=value*2+((n>>>shift)&1);if(++bits===6){out+=abc[value];bits=0;value=0;}}};
 put(rows.length,16);
 const widths=[...schema,...tail??[]].map((limit,i)=>{
  const high=rows.reduce((m,r)=>Math.max(m,r[i]??0),0),w=Math.max(1,Math.ceil(Math.log2(high+1)));
  if(w>limit)throw Error('Observation column overflow');put(w-1,5);return w;
 });
 for(const row of rows){if(row.length!==schema.length&&(!tail||row.length!==schema.length+tail.length))throw Error('Invalid observation row');
  schema.forEach((_,i)=>put(row[i]!,widths[i]!));if(tail){const more=row.length>schema.length;put(+more,1);if(more)tail.forEach((_,i)=>put(row[schema.length+i]!,widths[schema.length+i]!));}}
 if(bits)out+=abc[value*2**(6-bits)];return out;
}
export function unpackBits(text:string,schema:readonly number[],tail?:readonly number[]):number[][] {
 if(!text||text.length>1_000_000||!/^[A-Za-z0-9_-]+$/.test(text))throw Error('Invalid bit observation');
 let at=0;
 const get=(width:number)=>{let out=0;for(let i=0;i<width;i++){const c=abc.indexOf(text[Math.floor(at/6)]??'!');if(c<0)throw Error('Truncated bit observation');out=out*2+((c>>(5-at++%6))&1);}return out;};
 const n=get(16),widths=[...schema,...tail??[]].map(limit=>{const w=get(5)+1;if(w>limit)throw Error('Invalid observation column');return w;}),rows:number[][]=[];
 for(let i=0;i<n;i++){const row=schema.map((_,i)=>get(widths[i]!));if(tail&&get(1))row.push(...tail.map((_,i)=>get(widths[schema.length+i]!)));rows.push(row);}
 const padding=text.length*6-at;if(padding>=6||padding&&get(padding)!==0)throw Error('Trailing bit observation');return rows;
}
