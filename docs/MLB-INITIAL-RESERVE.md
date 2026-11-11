# Initial MLB reserve-roster construction

This is an initial CPU management preference, not an official 40-man pitching quota or a new user rule. The preserved source `src/leagues/us/player-supply.ts:29-40` describes balanced pitcher/hitter selection as a management preference and uses half the requested squad size. The common profile initializer projects its existing 13-pitcher / 26-active selection mix onto 40 reserve places: 20 pitchers and 20 hitters when the supplied organization supports it.

`initializeMajorReserve` retains the initially selected active players, then fills each role in the existing public keep/current order. If a role is short, the remaining owned candidates can fill the open places; a legal unbalanced reserve list is not rejected. An existing saved reserve list is returned unchanged. The active 26/13 and September 28/14 limits remain independent checks.

No player generation, ability, salary, service, contract, random draw, KBO/NPB profile, or frozen US source is changed by this selection helper. Initial H1 contract allocation subsequently follows the selected reserve members through its existing path.

Reason: the corrected full-window fixed-fixture test stopped on 2026-07-09 with Philadelphia's initial reserve list at 26 pitchers / 14 hitters. Five unavailable long-term hitters and one DTD hitter left at most 22 legally active players under the 13-pitcher limit. The diagnostic is preserved in `audits/league-profile-step8-20261107/performance-diagnostic-02` outside this repository.

This change does not implement ongoing DFA, injured-list reserve exceptions, or in-season 40-man vacancy replenishment. Those remain explicit follow-up roster integration work. A fixed-cohort single-season performance pass, if obtained, must not be described as long-term or founding-flow completion.
