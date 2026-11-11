# MLB profile catalogue, alignment and park references

Stage 8 working notes, 2026-11-07. These are profile data, not changes to the frozen US simulator or the KBO/NPB profiles.

## Confirmed decisions and identity

- The approved founding cities are Portland, Nashville, Charlotte and Salt Lake City. The closest current venue determines AL/NL; the other expansion club joins the opposite league. A user choosing an NL city therefore receives Portland as the AI location. A Portland user receives one of the three approved NL cities through a deterministic isolated seed calculation.
- Existing 30 club IDs retain the frozen US source codes with the common-profile `mlb-` prefix. Existing 30-team history retains its AL/NL and three five-team divisions until the first major-league participation year. The preparation year does not prematurely replace the major alignment.
- Names use public geographic labels and fictional nicknames. Twenty previously supplied fictional nicknames are retained; the other ten come from the existing fictional nickname pool. Colors, owners and park names are fictional. No logos or actual club nicknames are included.
- Korean is the canonical saved text. English/Japanese labels are explicit resources; selecting a display language does not change generated clubs.

## Approved geographic realignment implementation

`mlb-geography.json` stores the official 2026 venue points and the four Census place representative points. A city point is not a proposed stadium location.

- Venue data: <https://statsapi.mlb.com/api/v1/teams?sportId=1&season=2026&hydrate=venue(location)>.
- City points: <https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_place_national.zip>.
- Source hashes are included in the JSON; raw evidence is under `../audits/league-profile-step8-20261107/`.

The distance objective is the sum of the six pairwise great-circle distances in each four-member division. Haversine distance uses mean Earth radius 6,371,008.8 m and rounds each pair to integer metres. An exact subset dynamic program partitions each 16-team league into four groups of four. Canonical ID order breaks equal-objective ties. Division labels 1–4 follow group longitude from west to east, then latitude/ID for ties.

The saved `MlbAlignment` includes version, first participation year, both chosen cities, league/division/farm maps and objective totals. Loading and later seasons validate and consume that snapshot; they do not redraw cities or solve again. Farm groups follow the approved M1 correspondence AL→`aaa-a`, NL→`aaa-b`; historical 30-team AAA structure remains the schedule module's separate official source.

The pure four-city helper measurement was 3.49–9.17 ms on the recorded Node environment. This is not the performance result for league generation, scheduling or a season; see `catalog-alignment-results.json` and `catalog-alignment-timing.log` in the audit directory.

## Park geometry: source facts and model projection

`mlb-park-data.json` contains only numeric reference IDs, roof types and the thirty 2026 distance/height rows from [Baseball Savant's Dimensions table](https://baseballsavant.mlb.com/leaderboard/statcast-park-factors?type=dimensions&year=2026). The table also contains three non-home special venues; those rows are excluded. Real venue branding is retained only in the external audit source, not in the runtime catalogue.

Each source row supplies LF Line, LF Gap, CF, RF Gap and RF Line distance and height in feet. Runtime converts each value to metres using 0.3048 and rounds to 0.1 m. Both gaps are placed at the engine's fixed ±22.5° angles; their precise survey angles were not independently confirmed. Straight interpolation between the five points is a game model and does not reproduce every real fence corner. Deepest/highest points are not substituted for the centre sample.

The more specific 2026 Savant table takes precedence over [StatsAPI venue fieldInfo](https://statsapi.mlb.com/api/v1/teams?sportId=1&season=2026&hydrate=venue(location,fieldInfo)). The latter contains conflicting older values, including Detroit CF420 ft and Seattle CF405 ft versus Savant412/401 ft. Boston's source centre388 ft must not be replaced by its deepest417 ft. API dimensions are kept in the audit evidence but not used in the runtime layouts.

The direct Savant HTML request returned403. The available primary-source search index returned all33 table rows, stored in `official-savant-park-dimensions-2026.json`; no access restriction was bypassed. Roof status is from the separately captured official2026 StatsAPI response and its SHA receipt.

All reference arrays/objects are immutable singletons so renderer/park-effect caches can share them. The two expansion parks use fictional `[100,116,122,116,100]` m fences and uniform3 m walls. This is a neutral game template, not a surveyed Portland/Nashville/Charlotte/Salt Lake City proposal. Historical renovations/relocations are not reconstructed: the2026 template is fixed throughout fictional history.

Two source layouts have3 ft walls that round to0.9 m (Los Angeles AL at both corners, Los Angeles NL at right). They are preserved as reference geometry; the existing user editor minimum1 m is unchanged. Editing a real reference may therefore require the user to raise those points to the editor's permitted range. No source wall is silently clamped.

## Weather scope and remaining assumptions

- The current approved first-schedule path explicitly sets `MLB_WEATHER=null`. It does not simulate weather cancellations, suspended-weather games or storm damage. This is not a completed real-weather simulation feature.
- The thirty clubs and four cities have geographic display-group metadata. Each unused climate multiplier is1. These are neutral placeholders, not NOAA observations, forecasts, or probabilities inferred from rainfall.
- Eight current home parks have a fixed/retractable roof according to StatsAPI: `mlb-ari`, `mlb-hou`, `mlb-mia`, `mlb-mil`, `mlb-sea`, `mlb-tb`, `mlb-tex`, `mlb-tor`. Their club `stadium.size` is `dome`. Available retractable cover is modeled as covered; actual opening schedules and air-conditioning differences are not simulated. The existing renderer roof-hiding camera policy remains unchanged.
- Common35000-seat capacity,20000 baseline attendance, neutral parkFactor1, no invented rivalry modifiers, no extra historic attendance boom/sponsor, midsize fictional owners and the1901 catalogue start are game inputs, not claims about real franchise founding/capacity/economics. The founding city populations are rounded model inputs650000/700000/900000/200000, with a common market index70; they are explicitly labeled as game values in all three languages, not census estimates.
- These data values remain editable profile constants. Later economy/flow/calibration integration must not relabel neutral assumptions as empirical results.

## Validation scope

The catalogue/alignment tests cover all30 IDs and historic membership, four-city deterministic alignment, persisted snapshot reuse, fictional names and complete ko/en/ja resources. Park tests cover all30 source conversions, current-versus-stale distinctions, five-point/roof provenance, immutable cache identity, editable-copy isolation, expansion defaults and explicit weather disablement. Whole-league, saved-game and renderer integration remain the parent Stage8 checks.

## Fictional player identities and source frequencies

`mlb-names.ts` reuses the existing multilingual language-family pools and the frozen N1 birth-country table (`src/leagues/us/data/birth-countries-2026.json`). Its country RNG key is the existing N1 key, preserving the approved948-player weighting, including the corrected appendix birthplace totals. The language-family fallback for Bahamas/Honduras is unchanged. Birth country is not treated as citizenship or as draft residency.

The Western pool is weighted using [Census2010 surname counts](https://www.census.gov/topics/population/genealogy/data/2010_surnames.html) and the [SSA male2000–2009 top200 given-name counts](https://www.ssa.gov/oact/babynames/decades/names2000s.html). Census matching ignores punctuation/diacritics for equivalent spellings.195 of the existing196 surnames and77 of146 given names match those tables. The unmatched surname and other given names each have explicit weight1000; this fallback, the fixed historical reference cohort and equal weights for other language pools are game assumptions, not population estimates. Existing Latin double-given-name probability0.15 and Western/Latin/Dutch junior probability0.04 are retained as name-form assumptions.

The name generator consumes exactly40 draws per call (eight attempts, five draws each), then uses a finite deterministic pool scan if all random candidates collide. It throws on pool exhaustion. Name/country streams never share the source ability RNG. The exclusion table includes the official2026 MLB player-name feed, the prior Japanese exact-name exclusions and a bounded historical/famous-name list. Matching normalizes punctuation/diacritics and checks Eastern name order. It is not a guarantee that no ordinary real person anywhere has a generated name. Only fictional generated identities are displayed; excluded names are filter data.

`origin.identity` persists all three name/country labels. `origin.entryEligibility` persists the separate approved R95/Q1 fictional residency and academic qualification using frozen helpers. The adapter's initial eligibility assessment uses the S15 historical template; it does not create a contract or a real first-signing date. Live draft/signing code must reassess qualification on the actual action date. `mlbHistoricalFirstSigningDate` is an explicitly exported template helper, not an implicit signing action.

Unverified Korean school/hometown/academic-history records are removed from the public biography; the country is the only generated birthplace detail. A zero-game amateur record is a compatibility sentinel, not a claimed result. The original negotiation intent is saved as `origin.sourceAmateurIntent` before clearing the incompatible public intent. Abilities, scouting, birthday, professional start, career, service, contract, team ownership and source draft year/category remain unchanged. Foreign-player objects and already converted identities pass through unchanged. The era-name pass preserves the saved identity instead of replacing it with a second name draw.

`mlbNameLabel` is a pure known-pool transliterator. The player-aware `mlbPlayerNameLabel` uses saved labels only when the current name still equals the canonical saved name, preserving edits. No global name-to-player lookup is used. New biography messages are provided in ko/en/ja in `src/i18n/profiles/mlb-names.json`.

Evidence files include the Census archive and hash receipt, the SSA200-row primary-source web extraction (direct request403, no bypass), and the official2026 public-player feed/hash receipt under the Stage8 audit directory. Tests compare500 country outcomes with the frozen N1 helper, verify1000 unique names and constant draw counts, force duplicate/exhausted-pool paths, check saved reload/locale invariance, and assert exact preservation of the source player's non-biography state.
