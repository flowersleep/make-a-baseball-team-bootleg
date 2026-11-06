import fs from 'node:fs';
import path from 'node:path';
import {createUSClubNames} from '../src/leagues/us/names';
import {US_RULES,US_FINANCE_PROFILES} from '../src/leagues/us/rules';
import {majorSchedule,minorSchedule} from '../src/leagues/us/schedule';
import {MINOR_LEVELS} from '../src/leagues/us/types';
const clubs=createUSClubNames('2026-design-preview',[
 {id:'us:user',league:'A',division:'east',city:{ko:'사용자 선택 지역',en:'User-selected location',ja:'ユーザーが選ぶ地域'}},
 {id:'us:cpu',league:'B',division:'west',city:{ko:'컴퓨터팀 선택 지역',en:'Selected CPU location',ja:'選択したCPU球団の地域'}},
]);
const major=majorSchedule(clubs,0);
const levels=Object.fromEntries(MINOR_LEVELS.map(level=>[level,minorSchedule(['A','B'].map(league=>clubs.filter(c=>c.league===league).map(c=>c.id+':'+level)),level,0).flat().length]));
const decisions=JSON.parse(fs.readFileSync(new URL('../docs/us-design-decisions.json',import.meta.url),'utf8'));
const report={status:'setup-save-integrated-career-incomplete',rules:US_RULES,budgets:US_FINANCE_PROFILES,clubs,schedules:{majorGames:major.flat().length,minorGames:levels,majorDateSlots:major.length},confirmed:decisions.confirmed,pending:decisions.pending};
const out=path.resolve('../audits/us-design-current.json');fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(out);
