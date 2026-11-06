/** Read-only diagnostic of the saved, production-derived opening attempt. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {usMinorFAOfferFits,usMinorFAUtility} from '../src/leagues/us/minor-free-agency';
import {usFAOfferFits} from '../src/leagues/us/free-agency';
import {MINOR_WEEKLY_USD_2026} from '../src/leagues/us/minor-contracts';
const ref=JSON.parse(await fs.readFile('../audits/us-live-opening.json','utf8'));
const s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('opening-latest') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
const m=s.offseason.market!,n=s.offseason.minorMarket!,open=(t:{signed?:unknown;unsigned?:boolean})=>!t.signed&&!t.unsigned;
const clubs=s.clubs.filter(c=>s.personnel.rights[c.id]!.length<175).map(c=>({club:c.id,user:c.id===s.userClub,owned:s.personnel.rights[c.id]!.length,reserve:s.personnel.reserve40[c.id]!.length,majorBudget:m.budgets[c.id],minorBudget:n.budgets[c.id],major:{available:m.order.filter(id=>open(m.talks[id]!)).length,interest:m.order.filter(id=>open(m.talks[id]!)&&m.talks[id]!.interest[c.id]).length,offers:m.order.filter(id=>open(m.talks[id]!)&&m.talks[id]!.offers[c.id]).length,affordable:m.order.filter(id=>open(m.talks[id]!)&&usFAOfferFits(m,id,c.id,m.talks[id]!.price)).length},minor:{available:n.order.filter(id=>open(n.talks[id]!)).length,interest:n.order.filter(id=>open(n.talks[id]!)&&n.talks[id]!.interest[c.id]).length,offers:n.order.filter(id=>open(n.talks[id]!)&&n.talks[id]!.offers[c.id]).length,affordable:n.order.filter(id=>open(n.talks[id]!)&&usMinorFAOfferFits(n,id,c.id,{...n.talks[id]!.price,level:n.talks[id]!.targetLevels[c.id]!,weeklyUSD:MINOR_WEEKLY_USD_2026[n.talks[id]!.targetLevels[c.id]!]})).length}}));
const bids=clubs.map(c=>({club:c.club,talks:n.order.filter(id=>open(n.talks[id]!)&&n.talks[id]!.offers[c.club]).map(id=>{const t=n.talks[id]!;return {id,offer:t.offers[c.club],ask:t.ask,floor:t.floor,utility:usMinorFAUtility(n,t,c.club,t.offers[c.club]!),decideOn:t.decideOn,patience:t.patience,interest:t.interest[c.club]}})}));
const report={date:s.date,sourceRoot:ref.root,marketBlocks:s.winter!.marketBlocks,rounds:[m.round,n.round],clubs,bids,shortage:clubs.reduce((v,c)=>v+175-c.owned,0)};
await fs.writeFile('../audits/us-opening-market-diagnostic.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,clubs:clubs.map(({majorBudget,minorBudget,...c})=>c)}));
