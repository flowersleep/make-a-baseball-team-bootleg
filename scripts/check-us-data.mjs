import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const read=name=>JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../src/leagues/us/data/${name}.json`,import.meta.url)),'utf8'));
const locations=read('locations'),nicknames=read('nicknames'),countries=read('birth-countries-2026');
if(locations.length!==30||nicknames.length<32)throw new Error('US naming data is incomplete');
for(const row of [...locations.map(r=>r.slice(3,6)),...nicknames,...countries.rows.map(r=>r.slice(3,6)),...read('name-suffixes')]){
 if(row.length!==3||row.some(s=>typeof s!=='string'||!s.trim())||/[가-힣]/.test(row[1]+row[2]))throw new Error('US data must include Korean, English and Japanese');
}
for(const i of [0,1,2])if(new Set(nicknames.map(row=>row[i])).size!==nicknames.length)throw new Error('Duplicate US nickname');
console.log('US naming data: three languages and unique nicknames verified.');
if(countries.rows.reduce((n,r)=>n+r[1],0)!==948||new Set(countries.rows.map(r=>r[0])).size!==countries.rows.length)throw new Error('US birthplace weights are inconsistent');
