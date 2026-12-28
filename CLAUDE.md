# Lamb Chomp

A one-thumb mobile puzzle game. Sheep slide across a small pasture, eat the grass they cross, and the field is cleared when no grass is left.

This file carries the context from the planning session (10–13 Nov 2026) in which the concept, the prototype and the decisions below were made. Read `docs/` before proposing changes to rules or scope.

## Status

- Concept and core rules: settled. The owner played the prototype and said all the mechanics feel good.
- Name: **Lamb Chomp** (decided 13 Nov 2026). Checked 25 Nov 2026; Lamb Chop trademark risk accepted by the owner. See D5.
- Playable prototype: `prototype/index.html`, a single self-contained HTML file with 8 fields.
- Level generator and scorer: `scripts/levelgen.ts` (`npm run levelgen`), built on the production solver. Legacy: `tools/gen.js`, `tools/check.js`.
- Levels: all five worlds done, 20 fields each, 100 fields in all (D8): field-04 opens World 3; field-05 opens World 4 and field-07 sits at its slot 15; field-06 opens World 5 (two sheep) and field-08 sits at its slot 15. Every field has a world.
- Tech stack for the real build: **React Native + Expo (TypeScript)**. See D4 in `docs/DECISIONS.md`.
- Monetization: free, ad-light (rewarded hint ads only), coins earned by play and spent on cosmetics, optional coin packs and remove-ads. See D6.

## Core rules (do not change without asking)

- The board is a grid. A swipe sends the selected sheep running in that direction until the next cell is a rock, the fence (board edge) or another sheep.
- Every cell the sheep enters is grazed: grass becomes bare soil, tall grass becomes grass. Tall grass therefore needs two passes.
- Mud stops the sheep on the cell it enters. Mud is not grass and never changes.
- Entering a flowerbed fails the field. The player must undo or restart.
- Sheep start on bare soil. With two sheep, the player taps one (or starts the swipe on it) to choose it. Sheep block each other.
- The field is cleared when no grass or tall grass remains.
- Par is the true minimum number of moves, found by breadth-first search. On screen it is called **Shepherd's best**. Rating (D7): exactly par earns three stars plus the shepherd's best badge; up to par + max(1, ceil(0.15 × par)) three stars; up to par + max(3, ceil(0.40 × par)) two stars; any other clear one star. Undo and hints do not affect the rating.

The production implementation is the pure module in `src/game/` (`slide`, `solve`, `parseLevel`, ...). It must behave identically to the reference `slide()` in `prototype/index.html`; the parity test in `src/game/__tests__/` enforces this. Sheep are indexed in scan order (left to right, top to bottom), as in the prototype; `tools/gen.js` numbers them in placement order.

## Layout

```
CLAUDE.md               this file
AGENTS.md               Expo/React Native guidance (Expo changes every SDK; check versioned docs)
README.md               how to use this bundle
App.tsx, index.ts       Expo app entry (React Native, SDK 58)
src/game/               pure rules + BFS solver + levels (src/game/levels/levels.json), with tests
assets/tiles/           exported tile PNGs + manifest; never edit by hand
assets/sheep/           exported sheep PNGs + manifest; never edit by hand
assets/fences/          exported fence PNGs + manifest; never edit by hand
assets/page/            exported dawn page PNGs + manifest; never edit by hand
assets/ui/              exported button, card, heading and star PNGs + manifest; never edit by hand
assets/icon/            exported app icon, Android icon, favicon and splash PNGs + manifest; never edit by hand
assets/sounds/          exported sound WAVs + manifest; never edit by hand
assets/fonts/           Caveat Brush and Kalam Bold, each with its licence (SIL OFL)
src/launch/             keeps the splash up until the first screen is ready, with tests
src/haptics/            plays the haptics; the only place that imports expo-haptics, with tests
src/sound/              plays the sounds; only its device.ts imports react-native-audio-api, with tests
src/economy/            coin/cosmetic/ad config and the balance simulation
scripts/gate.ts         runs every quality gate; scripts/gates/ holds the level and economy gates
scripts/export-tiles.ts exports the board tiles from docs/art/ink-and-wash to assets/tiles/
scripts/export-sheep.ts exports the sheep and selection ring the same way to assets/sheep/
scripts/export-fences.ts exports the fence parts the same way to assets/fences/
scripts/export-page.ts  exports the dawn page the same way to assets/page/
scripts/export-ui.ts    exports the buttons, cards, headings and stars the same way to assets/ui/
scripts/export-icon.ts  exports the app icon and splash picture the same way to assets/icon/
scripts/export-sounds.ts makes the sounds from docs/sound/recorded to assets/sounds/ (scripts/soundMaker.ts)
scripts/levelgen.ts     seeded level generator and scorer: candidates + shortlist for /new-levels
.claude/skills/         /deliver-feature, /fix-bug, /new-levels workflows
.claude/agents/         spec, planner, implementer, verifier, reviewer, bug and level agents
.claude/hooks/          pr-gate.mjs blocks `gh pr create` without verify + review evidence
.maestro/               Maestro flows run on the iOS Simulator during Verify
.github/workflows/      CI runs the same gates on every PR
docs/WORKFLOW.md        how features are delivered: stages, gates, impact flags
docs/DECISIONS.md       decision log, including the name
docs/GAME_DESIGN.md     rules, components, level format, parked ideas
docs/art/ink-and-wash/   the approved final art style (D10): pictures and the scripts that draw them
docs/sound/             the CC0 recordings the sounds are cut from, with their origins (D12)
docs/MARKET_NOTES.md    market research summary with sources
docs/NEXT_STEPS.md      roadmap to a shippable v1
prototype/index.html    playable prototype (open in a browser)
tools/gen.js            level generator + BFS solver (Node, no dependencies)
tools/check.js          replays stored solutions against the prototype's own rules
tools/levels.json       the 8 generated fields with their pars
```

## Commands

```
npm run gate            # all gates: typecheck, lint, jest, level gate, economy gate
npm run gate:levels     # every level valid, solvable, stored par = solver minimum
npm run gate:economy    # coin balance simulation; ads must be rewarded hints only
npm run levelgen        # level generator + scorer (scripts/levelgen.ts); see docs/GAME_DESIGN.md
npm run art:tiles       # re-export the tiles; needs Python 3 + Chrome, not used by CI
npm run art:sheep       # re-export the sheep
npm run art:fences      # re-export the fence parts (fences.py)
npm run art:page        # re-export the dawn page (page.py)
npm run art:ui          # re-export the buttons, cards, headings and stars (ui.py, page.py)
npm run art:icon        # re-export the app icon, Android icons, favicon and splash (icon.py)
                        # any edit to ink_gen.py or scripts/artExport.ts needs all six;
                        # an edit to page.py needs art:page and art:ui
npm run art:sounds      # re-make the sounds; needs only Node. Run it after any edit to
                        # soundMaker.ts, export-sounds.ts or docs/sound/recorded
npm test                # jest (rules, parity, properties, economy)
npx expo run:ios        # build and run on the iOS Simulator
scripts/maestro-flow.sh <udid> <flow> <out>   # one Maestro flow, hard time limit + one rerun on a driver hang
scripts/maestro-suite.sh <udid> <out>         # every flow that way (run in the background)
node tools/check.js     # legacy: replays stored solutions against the prototype
node tools/gen.js       # legacy generator; takes about 30 seconds
```

## Delivery workflow

All feature work goes through `/deliver-feature`, bugs through `/fix-bug`, new levels through `/new-levels`. See `docs/WORKFLOW.md`. The non-negotiables:
- Verify and Review are done by the `feature-verifier` and `feature-reviewer` subagents, never by the orchestrator.
- `npm run gate` must pass before Verify can pass.
- The PR hook blocks `gh pr create` unless `.delivery/verify.md` (`Overall: PASS`) and `.delivery/review.md` (`Verdict: APPROVE`) both record the current HEAD commit and the tree is clean. Any new commit means re-running Verify and Review.
- Never merge. The owner merges.
- Never weaken a test to make it pass.

`gen.js` is seeded, so it reproduces the same 8 fields. Change the seeds or the `specs` array to get new ones.

## Working agreements

- Keep the rules in one pure module with no rendering or platform code, and cover it with tests. Whatever the stack, port `slide()` first and prove it against `tools/check.js` solutions.
- Every shipped level must be verified solvable by the solver, with par stored alongside it.
- v1 scope is frozen (25 Nov 2026, D2) at: rocks, tall grass, mud, flowerbeds, two sheep, stars against par, undo, restart, ~100 levels, coin economy and cosmetics shop. Regrowing grass, gates and pressure plates, wolves, cliffs and herding are parked for later updates.
- The prototype's visual direction (deep spruce page, fenced paddock, buttery yellow accent, sheep that get rounder as they eat) was a starting point. The final art style is **Ink and wash** (D10); the approved pictures are in `docs/art/ink-and-wash/`. Everything on the screens is built in it: tiles, sheep, fences, page, lettering, buttons, field list, Shop and cleared card. The app icon and splash screen are built in it too.
- Explain game-engine specifics, not general programming.
