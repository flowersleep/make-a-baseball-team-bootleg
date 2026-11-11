import { afterEach, expect, it, vi } from 'vitest';
import type { VNode } from 'preact';
import { setLocale } from '../src/i18n';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { MLB_FOUNDING } from '../src/rules/profiles/mlb-founding';
import { MLB_CITIES, MLB_CITY_LABELS } from '../src/rules/profiles/mlb-cities';
import { createMlbAlignment } from '../src/rules/profiles/mlb-alignment';
import { NewGame, useFoundingForm, ProfileAssignment, ProfileBudgetPlans } from '../src/ui/NewGame';
import { NextNewGame } from '../src/ui/next/NewGame';
import { MlbAlignmentPreview, alignmentPreviewRows, mlbSelectionText } from '../src/ui/mlb-selection';
import { profileFoundingT } from '../src/ui/profile-founding-ui';
import { EXPANSION_ID } from '../src/league/expansion';
import { RIVAL_ID } from '../src/league/rival';
import labels from '../src/i18n/profiles/mlb-selection.json';
const display=vi.hoisted(()=>({ui:'old'}));
vi.mock('preact/hooks',()=>({useState:(initial:unknown)=>[typeof initial==='function'?initial():initial,vi.fn()],useEffect:()=>undefined,useMemo:(fn:()=>unknown)=>fn(),useCallback:(fn:unknown)=>fn,useRef:(current:unknown)=>({current})}));
vi.mock('../src/ui/useDisplay',()=>({useUi:()=>display.ui,useDark:()=>false}));
type Node=VNode<Record<string,any>>;
function nodes(value:unknown):Node[]{if(Array.isArray(value))return value.flatMap(nodes);if(!value||typeof value!=='object'||!('props' in value))return [];const n=value as Node;return [n,...nodes(n.props.children)];}
function text(value:unknown):string{if(typeof value==='string'||typeof value==='number')return String(value);if(Array.isArray(value))return value.map(text).join(' ');return value&&typeof value==='object'&&'props' in value?text((value as Node).props.children):'';}
let remove:(()=>void)|undefined;
afterEach(()=>{remove?.();remove=undefined;setEra(null);setLocale('ko');});
const form=()=>{remove=registerProfileForTest(MLB_PROFILE);return useFoundingForm('same-preview-seed','mlb');};

it('previews the authoritative saved 32-club alignment for all four cities and both entry years',()=>{
 for(const city of MLB_CITIES)for(const firstTeamYear of [2027,2028]){
  const request={cityId:city.id,seed:'same-preview-seed',firstTeamYear,userId:EXPANSION_ID,companionId:RIVAL_ID};
  const snapshot=MLB_FOUNDING.resolveAssignments!(request),before=JSON.stringify(snapshot);
  const expected=createMlbAlignment({userCityId:city.id,seed:request.seed,firstTeamYear,userTeamId:EXPANSION_ID,aiTeamId:RIVAL_ID});
  expect(snapshot.divisions).toEqual(expected.divisions);expect(snapshot.expansion?.user.league).toBe(city.id==='portland'?'al':'nl');
  for(const locale of ['ko','en','ja'] as const){
   const rows=alignmentPreviewRows(snapshot,'Edited User Club',locale);
   expect(rows).toHaveLength(8);expect(rows.every(row=>row.clubs.length===4)).toBe(true);
   expect(new Set(rows.flatMap(row=>row.clubs.map(club=>club.id))).size).toBe(32);
   expect(rows.flatMap(row=>row.clubs).find(club=>club.id===EXPANSION_ID)?.name).toBe('Edited User Club');
   if(locale!=='ko')expect(JSON.stringify(rows)).not.toMatch(/[가-힣]/);
  }
  expect(JSON.stringify(snapshot)).toBe(before);
 }
});

it.each(['ko','en','ja'] as const)('uses the same automatic preview and budget controls in both founding layouts (%s)',locale=>{
 setLocale(locale);const f=form();expect(f.financePlan).toBe('standard');expect(f.settings.financePlan).toBe('standard');
 expect(f.settings.profileAssignment).toEqual({league:f.assignmentPreview!.leagues[EXPANSION_ID],farmGroup:f.assignmentPreview!.farms[EXPANSION_ID]});
 expect(f.cityLabel(f.city)).toBe(MLB_CITY_LABELS.portland!.name[locale]);
 const assignment=ProfileAssignment({form:f}) as Node;expect(assignment.type).toBe(MlbAlignmentPreview);
 const preview=MlbAlignmentPreview(assignment.props as unknown as Parameters<typeof MlbAlignmentPreview>[0]);
 expect(nodes(preview).filter(node=>node.type==='select')).toHaveLength(0);
 expect(nodes(preview).filter(node=>node.props['data-division'])).toHaveLength(8);
 const plans=ProfileBudgetPlans({form:f});const buttons=nodes(plans).filter(node=>node.props['data-finance-plan']);expect(buttons).toHaveLength(3);
 buttons[2]!.props.onClick();expect(f.setFinancePlan).toHaveBeenCalledWith('investment');
 for(const ui of ['old','new']){
  display.ui=ui;const view=NewGame({seed:'same-preview-seed',leagueId:'mlb',busy:null,onFound:vi.fn(),onSpectate:vi.fn(),onPrepare:vi.fn(),onTakeover:vi.fn()});
  const rendered=NextNewGame((view as Node).props as unknown as Parameters<typeof NextNewGame>[0]);
  expect(nodes(rendered).some(node=>node.type===ProfileAssignment)).toBe(true);expect(nodes(rendered).some(node=>node.type===ProfileBudgetPlans)).toBe(true);
  expect(text(rendered)).not.toContain(mlbSelectionText('fundingPending'));
  expect(text(rendered)).toContain(mlbSelectionText('ownerPaid'));
  expect(f.fundingPending).toBe(false);
  expect(text(rendered)).not.toContain('퓨처스');expect(text(rendered)).not.toContain('12구단 라이벌');
 }
});

it('provides three-language messages and currency-specific entry-fee text without an assumed cash deduction',()=>{
 form();for(const entry of Object.values(labels)){
  expect(Object.keys(entry).sort()).toEqual(['en','es','ja','ko']);
  const tokens=(s:string)=>[...s.matchAll(/\{(\w+)\}/g)].map(match=>match[1]).sort();
  expect(tokens(entry.en)).toEqual(tokens(entry.ko));expect(tokens(entry.ja)).toEqual(tokens(entry.ko));
  expect(entry.en).not.toMatch(/[가-힣]/);expect(entry.ja).not.toMatch(/[가-힣]/);
 }
 for(const locale of ['ko','en','ja'] as const){setLocale(locale);const fees=profileFoundingT('ui.newGame.newGame.603e6670');expect(fees).not.toContain('원');expect(fees).not.toContain('엔');expect(fees).toContain('$');expect(fees.replaceAll(',','')).toContain('2200000000');}
});
