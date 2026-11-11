// Literal inventory only. Aliases also occur in the display-name replacement table.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const bundle=readFileSync(resolve(process.argv[2]??'dist/index.html'),'utf8');
const catalog=JSON.parse(readFileSync('src/presentation/fictional-catalog.json','utf8'));
const terms=[...new Set([...catalog.flatMap(row=>row.aliases), 'KBO','NPB','MLB','한국시리즈','日本シリーズ','World Series'])];
const matches=terms.map(term=>({term,occurrences:bundle.split(term).length-1})).filter(row=>row.occurrences);
const report={method:'Case-sensitive literal occurrence count; overlapping aliases counted independently. Includes replacement keys, bundled old text and internal identifiers; not a visible-screen or licensing conclusion.',uniqueTerms:matches.length,totalOccurrences:matches.reduce((n,row)=>n+row.occurrences,0),matches};
writeFileSync(resolve('../audits/career-ui-20261112/bundle-names.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({uniqueTerms:report.uniqueTerms,totalOccurrences:report.totalOccurrences}));
