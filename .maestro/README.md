# Maestro flows

End-to-end flows that drive the iOS Simulator build of Lamb Chomp (`appId: com.lambchomp.app`). The `feature-verifier` runs every flow here on an iPhone SE and a Pro Max simulator during Verify. See `.claude/skills/deliver-feature/references/native-verification.md` for the full procedure.

## Setup

1. Xcode with an iOS Simulator runtime, and Java 17+ (`java -version`). Homebrew's `openjdk@17` is keg-only. If `java -version` can't find it, either run the `sudo ln -sfn …` step from `brew info openjdk@17`, or prefix Maestro commands with `JAVA_HOME=/opt/homebrew/opt/openjdk@17`.
2. Install Maestro: `brew tap mobile-dev-inc/tap && brew install mobile-dev-inc/tap/maestro`, or `curl -fsSL "https://get.maestro.mobile.dev" | bash`. Check: `maestro --version`.
3. Boot a simulator: `xcrun simctl boot "iPhone SE (3rd generation)" && open -a Simulator`.
4. Build and install the app:
   - Debug, with Metro and fast refresh: `npx expo run:ios`
   - Release, no Metro (what Verify uses): `npx expo run:ios --configuration Release`

## Run

```bash
scripts/maestro-flow.sh <udid> .maestro/smoke.yaml .delivery/evidence/maestro-se   # one flow
scripts/maestro-suite.sh <udid> .delivery/evidence/maestro-se                     # all flows, one at a time
maestro studio                               # inspect the view hierarchy and build selectors
```

Workflow runs (Verify, bug reproduction, implementers trying flows) always use the two scripts rather than bare `maestro test`:
- **Time limit:** each attempt has a hard limit (`timeout -k`, 240 s by default, 480 s for the bob check) and runs under `caffeinate`, because macOS `timeout` stops counting while the Mac sleeps. An attempt that overruns anyway is logged as `SLEPT` and rerun.
- **Hang recovery:** after a driver hang, the script kills the leftover driver processes and reruns the flow once.
- **Log:** every attempt is logged to `<out-dir>/runs.tsv`.
- **Java:** the scripts find Homebrew's Java 17 themselves.
- **Reduce Motion:** run simulators have it on, so the selected sheep doesn't bob. See `native-verification.md` ("Running Maestro") for why.

For quick manual checks, plain `maestro test .maestro/<flow>.yaml` still works.

Against a **Debug** build, point `--test-output-dir` at `.delivery/evidence/` or outside the repo. Metro watches the repo, and a new screenshot file anywhere else in it can reload the app and reset the field mid-flow. `metro.config.js` blocks `.delivery/` from Metro. Release builds don't use Metro, so this doesn't affect them. A Debug build on a non-default Metro port also needs `RCT_jsLocation` set on the simulator; see `native-verification.md`, preflight step 5. With Reduce Motion on, a Debug build also shows an "Open debugger to view warnings" bar over Undo and Restart, so flows that tap them fail. Load the non-dev bundle instead: `xcrun simctl spawn <udid> defaults write com.lambchomp.app RCT_enableDev -bool false` (delete the key to undo).

## Writing flows

- One flow per player journey. Rules and edge cases belong in Jest, not here.
- Target elements by `id:` (a React Native `testID`), not by on-screen copy, wherever a testID exists.
- Start from a known state with `launchApp: { clearState: true }`, unless the flow tests saved progress. On the iOS Simulator `clearState` also deletes the save (`progress.json` in the app's Documents folder), so flows don't depend on run order.
- Take a `takeScreenshot` at each state worth reviewing; the verifier inspects them.
- Swipes: `swipe: { start: "50%,60%", end: "90%,60%", duration: 150 }` uses screen percentages. For a specific sheep, swipe from its element: `swipe: { from: { id: "sheep-0" }, direction: RIGHT }`.
- Field list: each world has a header (`world-header-1` … `world-header-5`; `world-header-more` for fields not yet in a world, which no shipped field is since World 5) whose accessibility label reads like `World 1, Rocks, 3 of 60 stars`. The list opens scrolled to the world holding the furthest open field, and that world's header stays pinned under the fixed bar while scrolling. Don't add scroll steps where a flow is meant to check that landing.
- Two-sheep fields: the selected sheep bobs, so Maestro's settle wait before each swipe runs to its timeout and every swipe takes a few seconds there. `waitToSettleTimeoutMs: 0` does not skip that wait on iOS, so back-to-back swipe checks run on a one-sheep field. Swipes started on an element (`from: {id: "sheep-1"}`) select that sheep; swipes started on grass or soil move the selected one.
- Cleared-field finish: with Reduce Motion on (every Verify simulator) there is no celebration, and the cleared card fades in at the moment the field is cleared. With Reduce Motion off (the bob check), the wash and hop play for about 0.9 s before the card. The flows' existing 3000 ms waits on the card cover that; don't add `waitForAnimationToEnd` or sleeps for it. Maestro's settle wait outlasts the celebration, so a flow can't tap within the 0.9 s: the `finish-skip` tap is checked in Jest (`FieldScreen.finish.test.tsx`).

- Head dips and munches: with Reduce Motion on there are none, so no flow can show them. They need a recording with Reduce Motion off (`xcrun simctl io <udid> recordVideo`), and Maestro's settle wait outlasts the munches (0.56 or 0.82 s), so a flow can't act during one. The rules for cutting them short are in Jest (`session.munch.test.ts`, `Sheep.munch.test.tsx`).
- Tile pops: with Reduce Motion on there are none, and tiles change at the swipe, so no flow can show them. They need a recording with Reduce Motion off, like the head dips. Cell labels change at the swipe either way, so label checks need no extra wait. The timing rules are in Jest (`pop.test.ts`, `TilePops.test.tsx`).

## Known Maestro limits (2.12.1, iOS)

Don't plan an acceptance check that depends on these:

- **Clipped elements count as visible.** `assertNotVisible` fails for an element clipped behind another view, such as a world header pushed up behind the field list's top bar.
- **`below:` / `above:` compare only top edges.** In the cleanup batch (#24) an `assertNotVisible {id: world-header-1, below: {id: field-list-back}}` matched a header hidden behind the bar on both devices, so it can't tell "hidden behind the bar" from "visible".
- **Children of an accessible button are hidden.** An accessible `Pressable` hides its children from Maestro. Keep text a flow reads, like `coin-balance`, as a sibling of the button, not inside it.
- **Whole-label matching.** `text:` must match the element's whole accessibility label, so `text: "Equip"` does not match "Equipped".

For a check Maestro can't express, use a Jest test on the logic, or a pixel check on a flow screenshot with its scale taken into account (SE is @2x, Pro Max is @3x).

## Seeded flows

Maestro cannot write files, so a flow that must start from a particular save names one in a header line:

```yaml
# seed: v1-300-coins.json
```

Before each attempt (the rerun after a driver hang too), `scripts/maestro-flow.sh` stops the app, finds its data container with `xcrun simctl get_app_container <udid> com.lambchomp.app data`, removes any `progress.json.tmp` and `progress.corrupt.json`, and copies `.maestro/seeds/<file>` to `Documents/progress.json`. The app must already be installed; if it is not, the attempt is logged as `FAIL` ("seed: app not installed"). There is no test hook in the app.

- Seeded flows never use `clearState: true`, which deletes the seed. Run them through the script: a bare `maestro test` starts from whatever save is on the simulator.
- Seeds live in `.maestro/seeds/`. `scripts/__tests__/maestroSeeds.test.ts` checks that every seed a flow names exists and is an honest save: it loads with its coins unchanged, and they equal what its fields paid out, so a flow's balance assertions hold.
- `v1-300-coins.json`: a version-1 save with fields 1-12 cleared at par (3 stars and the badge each) and 300 coins. The app opens on field 13 (`w1-13`, par 10).
- `v1-550-coins.json`: a version-1 save with fields 1-22 cleared at par (3 stars and the badge each) and 550 coins, exactly Autumn Field (200) plus Moonlit Pasture (350). `ink-sheep.yaml` buys Black Sheep (100) and Golden Fleece (400) from it and ends with 50. `ink-fences.yaml` buys White Picket (150) and Hawthorn Hedge (250) and ends with 150.
- `v1-all-cleared.json`: a version-1 save with all 100 fields cleared at par (3 stars and the badge each) and 2500 coins. With no `startField`, the app opens on the field list, at World 5, over field 1.

## Flows

| Flow | Status |
|---|---|
| `smoke.yaml`: launch and render | Done (asserts `id: "app-root"`) |
| `field-1.yaml`: open field 1, check the board against `field-01`, the "SHEPHERD'S BEST" caption (no "PAR") and the star targets; play the par solution `U L D R U`, assert every cell grazed and the cleared card (3 of 3 stars, badge, +25 coins, Next and Fields); a later swipe is ignored | Done (`star-targets` is matched on its accessibility label, which replaces the visible text on iOS) |
| `blocked-swipe.yaml`: swipe into the fence, assert no move counted; two quick swipes `U` then `L`, assert both applied; a ~8 pt swipe is ignored and a ~24 pt swipe is a move (16 pt threshold measured from touch-down) | Done (the buffer mechanism itself is guarded by Jest, `src/play/__tests__/session.test.ts`) |
| `undo-restart.yaml`: field 1, both buttons disabled at launch; swipe UP, Undo restores the sheep and grass; two moves, Restart restores the starting field and disables both buttons; corners and controls on screen | Done (disabled state read with `enabled: false`) |
| `flowerbed-fail.yaml`: open field 61 (field-05) with the hidden `startField: 61` launch argument, assert its star targets (12 and 14); trample the flowerbed (RIGHT, UP), assert "Flowers trampled", the trampled tile and no hint; a later swipe is ignored; Undo restores and the field accepts swipes; fail again and Restart restores the starting field | Done |
| `progress-persists.yaml`: clear field 1 at par (3 stars, badge, +25), Next opens Field 2; `stopApp`, relaunch without clearState: Field 2 opens; the field list shows `World 1, Rocks, 3 of 60 stars`, tile 1 with 3 stars and the badge, tile 2 open, tile 3 locked, 25 coins; tile 1 reopens field 1 with the saved best | Done (the only unseeded flow that relaunches without clearState; the seeded Shop flows below relaunch too) |
| `field-list.yaml`: one move on field 1, open the list (only tile 1 open, 0 coins, `World 1, Rocks, 0 of 60 stars` header), a swipe and a locked-tile tap change nothing; scroll to `world-header-2` (`0 of 60 stars`), then to tile 100 (locked) with `world-header-4` (`World 4, Flowerbeds, 0 of 60 stars`) pinned and `world-header-5` (`World 5, Two sheep, 0 of 60 stars`) on screen, no `world-header-more`, and the fixed bar on screen; Back returns to field 1 with the move and board unchanged | Done. World 5's five rows fit on screen on both devices, so `world-header-5` is a layout check; the pinned header at the end of the list is World 4's (seen in both devices' `field-list-more` screenshots), and `world-header-4` is the pin test; see the flow header. The More fields group is covered by Jest with synthetic levels. The last screenshot keeps its name `field-list-more` |
| `field-list-worlds.yaml`: open field 21 (field-03) with `startField: 21`, clear it at par `D U L D R U R D L`; Fields opens the list on World 2 with no scroll step: `World 2, Tall grass, 3 of 60 stars`, tile 21 saved, tile 22 open, tile 40 on screen, tile 1 not visible | Done. No `assertNotVisible` on `world-header-1`: pinned headers push it just above the viewport behind the top bar, and Maestro counts that clipped frame as visible. A `below: {id: "field-list-back"}` selector does not separate the cases either: in Maestro 2.12.1 `below:` compares only top edges; see the flow |
| `field-07-next.yaml`: open field 75 (field-07) with `startField: 75` (7 rows), targets 14 and 17, corners on screen; play `L D R U R D L R U D L D`, cleared card with 3 stars, badge and +25, corners still in the tree; Next opens Field 76 (w4-16, the field after field-07 since World 4) fresh: moves 0, par 14, targets 17 and 20, the one-sheep start label (`Sheep, column 3, row 1`), no second sheep, all four corners | Done. The screenshot after Next is `field76-start` (was `field8-start`) |
| `two-sheep.yaml`: open field 81 (field-06) with `startField: 81`; both sheep labels and the `sheep-0-selected` ring at the start; a grass tap changes nothing; a tap on `sheep-1` selects it with no move (Undo stays disabled); swipes started on grass move the selected sheep, a swipe started on `sheep-1` selects and moves it; Undo keeps sheep 2 selected, Restart selects sheep 1; play par (`0R 0U`, then `U D R U D L U R` started on `sheep-1`): 3 of 3 stars, badge, +25 coins; the field list opens on World 5 with no scroll step (auto-scroll): `World 5, Two sheep, 3 of 60 stars`, field 81 saved, field 82 (w5-02) open, field 83 (w5-03) locked, 25 coins | Done. Since World 5 the field after field-06 is w5-02 (field 82); the later locked field is field 83, which stays locked because only field 81 was cleared |
| `two-sheep-field-8.yaml`: open field 95 (field-08, slot 15 of World 5) with `startField: 95`, targets 15 and 19, sheep 1 selected; play par `1R 1U 0D 0U 0R 0L 0D 0L 0U 0R 0L 0D 0R`, switching sheep by swipe start, a label check after every move; cleared card with 3 of 3 stars, badge and +25 | Done |
| `two-sheep-threshold.yaml`: on field-06 (Field 81), from grass a 3% swipe (11-13 pt) does nothing and a 5% swipe (19-22 pt) moves the selected sheep; from `sheep-1` a 3% swipe selects it without a move and a 5% swipe moves it; a long press on a sheep changes nothing. Then field 1's par `U L D R U` as five back-to-back swipes with no waits clears it at par (rapid swipes, owner condition on the T5 decision; a touch within about 16 ms of a lift is a known, accepted gap) | Done. Probe start points are shared screen percentages (x 43%; `sheep-1` y 71%, `cell-2-2` y 49%), measured on the SE and computed for the Pro Max; see the flow header |
| `shop.yaml`: clean install, one move on field 1; the list's coin pill (`coin-balance` "0 coins", `shop-button` "Shop, 0 coins") opens the Shop; Sheep tab selected first, Classic Wool "Equipped", Black Sheep and Golden Fleece "Need N more" and disabled, tapping one opens no confirm; tapping a row tries the look on in `shop-preview`; Fence and Paddock tabs (switching tab drops the try-on), their rows and insufficient actions; `shop-back`, then Back returns to field 1 with the move and board unchanged | Done. Screenshots `shop-sheep`, `shop-fence`, `shop-paddock` (no scroll step: the Shop must fit the SE) |
| `shop-v1-save.yaml` (`# seed: v1-300-coins.json`): the v1 save opens field 13 with 300 coins and `World 1, Rocks, 36 of 60 stars`; Buy on Black Sheep opens the confirm (question, balance after, preview), Cancel changes nothing; Buy charges 100 (200 left), equips it, and Golden Fleece reads "Need 200 more"; equip Classic Wool and Black Sheep again with no charge; the list and field 13 show the result; `stopApp` and relaunch: 200 coins, 36 stars, Black Sheep equipped | Done. Screenshots `shop-confirm`, `shop-bought-insufficient`, `field-black-sheep`, `field-black-sheep-relaunch` |
| `shop-clear-and-buy.yaml` (`# seed: v1-300-coins.json`): clear field 13 at par `D L D U L D R U R D` (+25, 325 coins), buy Hawthorn Hedge from the card's Fields (75 left, White Picket "Need 75 more"), the cleared field shows the hedge; `stopApp` and relaunch: field 14 opens, 75 coins, 39 of 60 stars, tile 13 with 3 stars and the badge, the hedge equipped | Done. Screenshots `field-hedge-cleared`, `field-hedge-relaunch` |
| `ink-paddocks.yaml` (`# seed: v1-550-coins.json`): open field 99 (w5-19, every tile kind, the smallest cells) with `startField: 99`, one label per tile kind; swipe UP from `cell-2-1` tramples the flowerbed (`cell-4-2` reads "trampled flowerbed"), Undo restores the bed and the grass; buy Autumn Field (350 left), then Moonlit Pasture (0 left), each with its confirm preview, and return to field 99 with the move count still 0 | Done. The pictures are judged by eye from the screenshots `ink-field-*`, `ink-confirm-*`, `ink-shop-*`, `ink-trampled-summer` and `ink-undo-summer`; the exact images are guarded by Jest |
| `ink-sheep.yaml` (`# seed: v1-550-coins.json`): field 1 with `startField: 1`: `U L` (thin, in the corner), `D` (half full), `R` (full, facing right), Undo and Restart; buy Black Sheep (450 left), then Golden Fleece (50 left), each with its confirm preview, the Shop and field 1; relaunch on field 81: the ring on sheep 1, tap sheep 2, then `L U R D` started on it (thin, half full, full; up and down keep the side) while sheep 1 stays thin | Done. The pictures are judged by eye from the screenshots `sheep-classic-*`, `sheep-confirm-*`, `sheep-shop-*`, `sheep-black-field`, `sheep-golden-field` and `sheep-ring-*`; sizes, sides and exact images are guarded by Jest |
| `ink-fences.yaml` (`# seed: v1-550-coins.json`): Timber Rail on fields 1, 4 (5x6), 16 (6x7) and 99 (7x6), the tightest fields on the SE, each opened by a relaunch with `startField`; buy White Picket (400 left), then Hawthorn Hedge (150 left), each with its confirm preview, and open fields 4, 16 and 99 again; on field 99 with the hedge both buttons start disabled, UP from `cell-2-1` tramples the flowerbed ("Flowers trampled"), and Undo returns to 0 moves with both buttons disabled | Done. The pictures are judged by eye from the screenshots `fence-timber-*`, `fence-picket-*`, `fence-hedge-*`, `fence-confirm-*` and `fence-shop-*`: whole fence, clear of the text and the screen edge, horizon at one height, dark status bar on the field and in the Shop, light only while the buy confirm is open. The exact pieces, pixels and text contrast are guarded by Jest |
| `ink-screens.yaml` (`# seed: v1-550-coins.json`): fields 4, 16 and 100, each opened by a relaunch with `startField`; field 61 `R U` tramples the flowerbed (the two-line message, Undo and Restart enabled) and Undo takes it back; the field list opens on World 2 with its header pinned, then a short scroll under it; the Shop's three tabs with all rows on screen, Hawthorn Hedge tried on, Moonlit Pasture's buy confirm and Cancel (550 coins kept); field 1 at par `U L D R U` for the cleared card | Done. Verify also runs it on the SE at XXL, XXXL and the largest accessibility size (`xcrun simctl ui <udid> content_size extra-extra-extra-large`, back to `large` afterwards). The look is judged by eye from the screenshots `ink-field*`, `ink-failed`, `ink-after-undo`, `ink-list*`, `ink-shop-*`, `ink-confirm` and `ink-cleared`; text fit, contrast and wording are guarded by Jest |
| `launch-list.yaml` (`# seed: v1-all-cleared.json`): launch with every field cleared and no `startField`: the field list opens by itself on World 5 with no scroll step (`World 5, Two sheep, 60 of 60 stars`, 2500 coins, tile 100 with 3 stars and the badge); open field 100 (w5-20), a swipe RIGHT from `sheep-1` is one move and stops at the rock | Done. Screenshots `launch-list` and `launch-list-field100-moved`. The splash dissolving into the list is judged from recordings, not here |
