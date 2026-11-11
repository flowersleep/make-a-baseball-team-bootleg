import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
const gate=vi.hoisted(()=>({enabled:false}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import { parseSave } from '../src/save/format';
import { apply } from '../src/league/actions';
import { syncCampus } from '../src/league/club-campus';
import type { LeagueState } from '../src/league/state';
afterEach(()=>{gate.enabled=false;});

it('advances an existing save identically when its old facilities are projected onto the campus',()=>{
  const s=parseSave(gunzipSync(readFileSync(new URL('./fixtures/save-2.0.83.json.gz',import.meta.url))).toString()).snapshot!.state as LeagueState;
  const projected=structuredClone(s);
  apply(s,{kind:'days',days:20});
  gate.enabled=true;syncCampus(projected);apply(projected,{kind:'days',days:20});
  // The sole additive data is the optional map; old facilities have no newly purchased effects.
  expect(projected.user!.campus).toBeDefined();delete projected.user!.campus;
  expect(projected).toEqual(s);
});
