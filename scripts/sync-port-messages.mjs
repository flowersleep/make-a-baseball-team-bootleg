import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// port-messages.tsv (the port) and content-messages.tsv (club content, docs/CLUB-CONTENT-HANDOFF.md) share one namespace.
const lines=['port-messages.tsv','content-messages.tsv'].flatMap(f=>fs.readFileSync(path.join(root,'src/i18n',f),'utf8').trimEnd().split(/\r?\n/).slice(1));
const rows=lines.map((line,i)=>{const cells=line.split('\t');if(cells.length!==4||cells.some(x=>!x.trim()))throw new Error(`Incomplete three-language message on row ${i+2}`);return cells});
if(new Set(rows.map(x=>x[0])).size!==rows.length)throw new Error('Duplicate port message key');
if(rows.some(x=>x[0].startsWith('port.')))throw new Error('TSV keys omit the automatic port. namespace prefix');
const reverseTranslations=new Map();
for(const [key,ko,en,ja] of rows){
 const previous=reverseTranslations.get(ko),signature=JSON.stringify([en,ja]);
 if(previous&&previous.signature!==signature)throw new Error(`Conflicting translations for identical Korean text: ${previous.key} / ${key}`);
 reverseTranslations.set(ko,{key,signature});
}
const catalogs={};
const authoritativeKeys=new Set(rows.map(([key])=>'port.'+key));
const korean=JSON.parse(fs.readFileSync(path.join(root,'src/i18n/locales/ko.json'),'utf8'));
for(const [i,lc]of ['ko','en','ja'].entries()){
 const file=path.join(root,`src/i18n/locales/${lc}.json`),res=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const [key,...text]of rows){if(process.argv.includes('--check')&&res['port.'+key]!==text[i])throw new Error(`Stale catalog: ${lc}/port.${key}`);res['port.'+key]=text[i]}
 // The legacy reverse lookup votes across duplicate Korean strings. Keep identical
 // UI copy consistent, so a newly corrected translation cannot lose that vote.
 for(const [,ko,en,ja]of rows) for(const [key,value]of Object.entries(korean)) if(value===ko&&!authoritativeKeys.has(key)){
  const next=[ko,en,ja][i];
  if(process.argv.includes('--check')&&res[key]!==next)throw new Error(`Stale duplicate: ${lc}/${key}`);
  res[key]=next;
 }
 catalogs[lc]=res;if(!process.argv.includes('--check'))fs.writeFileSync(file,JSON.stringify(res,null,2)+'\n');
}
const typed='// Literal return types preserve existing Korean discriminated unions.\nexport const koSource = '+JSON.stringify(catalogs.ko,null,2)+' as const;\n';
const typedPath=path.join(root,'src/i18n/ko-types.ts');
if(process.argv.includes('--check')){if(fs.readFileSync(typedPath,'utf8')!==typed)throw new Error('Stale ko-types.ts');}
else fs.writeFileSync(typedPath,typed);
console.log(`Validated ${rows.length} port messages in ko/en/ja.`);
const native = Object.fromEntries(['ko','en','ja'].map(lc=>[lc,Object.fromEntries(Object.entries(catalogs[lc]).filter(([key])=>key.startsWith('port.native.')).map(([key,value])=>[key.slice(12),value]))]));
const nativePath=path.join(root,'desktop/messages.json'), nativeText=JSON.stringify(native,null,2)+'\n';
if(process.argv.includes('--check')){if(fs.readFileSync(nativePath,'utf8')!==nativeText)throw new Error('Stale desktop messages');}
else fs.writeFileSync(nativePath,nativeText);
