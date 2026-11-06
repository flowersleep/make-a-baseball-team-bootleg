import fs from 'node:fs';
import {createHash} from 'node:crypto';
const url='https://www.mlb.com/news/mlb-draft-2026-bonus-pool-pick-values';
const response=await fetch(url);if(!response.ok)throw new Error('Reference HTTP '+response.status);
const raw=await response.text();
const plain=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,'\n').replaceAll('&nbsp;',' ').replaceAll('&amp;','&');
const values=new Map();
for(const row of plain.matchAll(/^([0-9]+)\. [^\n:]+: \$([0-9,]+)/gm)){
 const pick=Number(row[1]),value=Number(row[2].replaceAll(',',''));
 if(values.has(pick)&&values.get(pick)!==value)throw new Error('Conflicting slot '+pick);
 values.set(pick,value);
}
if(values.size!==313||values.get(1)!==11_350_600||values.get(313)!==191_900)throw new Error('Unexpected source table shape');
const slots=Array.from({length:313},(_,i)=>{const value=values.get(i+1);if(!Number.isSafeInteger(value))throw new Error('Missing slot '+(i+1));return value});
if(slots.some((v,i)=>i>0&&v>slots[i-1]))throw new Error('Non-monotone slots');
const data={version:1,baseSeason:2026,source:url,sourceDate:'2026-07-11',retrievedOn:'2026-10-28',sourceSHA256:createHash('sha256').update(raw).digest('hex'),currency:'USD',slots,policyBeyondPublished:'User-approved DS1 uses the final published value beyond overall313 in rounds1-10. Real club assignments and forfeitures are not imported.'};
fs.writeFileSync('src/leagues/us/data/draft-slots-2026.json',JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify({slots:slots.length,first:slots[0],last:slots.at(-1),sourceSHA256:data.sourceSHA256}));
