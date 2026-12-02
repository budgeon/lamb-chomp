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
maestro test .maestro/                       # all flows on the booted simulator
maestro test .maestro/smoke.yaml             # one flow
maestro --device <udid> test .maestro/ --test-output-dir .delivery/evidence/maestro-se
maestro studio                               # inspect the view hierarchy and build selectors
```

Against a **Debug** build, point `--test-output-dir` at `.delivery/evidence/` or outside the repo. Metro watches the repo, and a new screenshot file anywhere else in it can reload the app and reset the field mid-flow. `metro.config.js` blocks `.delivery/` from Metro. Release builds don't use Metro, so this doesn't affect them. A Debug build on a non-default Metro port also needs `RCT_jsLocation` set on the simulator; see `native-verification.md`, preflight step 5.

## Writing flows

- One flow per player journey. Rules and edge cases belong in Jest, not here.
- Target elements by `id:` (a React Native `testID`), not by on-screen copy, wherever a testID exists.
- Start from a known state with `launchApp: { clearState: true }`, unless the flow tests saved progress. On the iOS Simulator `clearState` also deletes the save (`progress.json` in the app's Documents folder), so flows don't depend on run order.
- Take a `takeScreenshot` at each state worth reviewing; the verifier inspects them.
- Swipes: `swipe: { start: "50%,60%", end: "90%,60%", duration: 150 }` uses screen percentages. For a specific sheep, swipe from its element: `swipe: { from: { id: "sheep-0" }, direction: RIGHT }`.
- Two-sheep fields: the selected sheep bobs, so Maestro's settle wait before each swipe runs to its timeout and every swipe takes a few seconds there. `waitToSettleTimeoutMs: 0` does not skip that wait on iOS, so back-to-back swipe checks run on a one-sheep field. Swipes started on an element (`from: {id: "sheep-1"}`) select that sheep; swipes started on grass or soil move the selected one.

## Flows

| Flow | Status |
|---|---|
| `smoke.yaml`: launch and render | Done (asserts `id: "app-root"`) |
| `field-1.yaml`: open field 1, check the board against `field-01`, the "SHEPHERD'S BEST" caption (no "PAR") and the star targets; play the par solution `U L D R U`, assert every cell grazed and the cleared card (3 of 3 stars, badge, +25 coins, Next and Fields); a later swipe is ignored | Done (`star-targets` is matched on its accessibility label, which replaces the visible text on iOS) |
| `blocked-swipe.yaml`: swipe into the fence, assert no move counted; two quick swipes `U` then `L`, assert both applied; a ~8 pt swipe is ignored and a ~24 pt swipe is a move (16 pt threshold measured from touch-down) | Done (the buffer mechanism itself is guarded by Jest, `src/play/__tests__/session.test.ts`) |
| `undo-restart.yaml`: field 1, both buttons disabled at launch; swipe UP, Undo restores the sheep and grass; two moves, Restart restores the starting field and disables both buttons; corners and controls on screen | Done (disabled state read with `enabled: false`) |
| `flowerbed-fail.yaml`: open field 23 (field-05) with the hidden `startField: 23` launch argument, assert its star targets (12 and 14); trample the flowerbed (RIGHT, UP), assert "Flowers trampled", the trampled tile and no hint; a later swipe is ignored; Undo restores and the field accepts swipes; fail again and Restart restores the starting field | Done |
| `progress-persists.yaml`: clear field 1 at par (3 stars, badge, +25), Next opens Field 2; `stopApp`, relaunch without clearState: Field 2 opens; the field list shows tile 1 with 3 stars and the badge, tile 2 open, tile 3 locked, 25 coins; tile 1 reopens field 1 with the saved best | Done (the only flow that relaunches without clearState) |
| `field-list.yaml`: one move on field 1, open the list (only tile 1 open, 0 coins), a swipe and a locked-tile tap change nothing, the grid scrolls until tile 26 is visible under the fixed header, Back returns to field 1 with the move and board unchanged | Done |
| `field-7-to-8.yaml`: open field 25 (field-07) with `startField: 25` (7 rows), targets 14 and 17, corners on screen; play `L D R U R D L R U D L D`, cleared card with 3 stars, badge and +25, corners still in the tree; Next opens Field 26 (field-08) fresh with targets 15 and 19 and the two-sheep labels (`Sheep 1, selected, …`, `Sheep 2, …`) | Done |
| `two-sheep.yaml`: open field 24 (field-06) with `startField: 24`; both sheep labels and the `sheep-0-selected` ring at the start; a grass tap changes nothing; a tap on `sheep-1` selects it with no move (Undo stays disabled); swipes started on grass move the selected sheep, a swipe started on `sheep-1` selects and moves it; Undo keeps sheep 2 selected, Restart selects sheep 1; play par (`0R 0U`, then `U D R U D L U R` started on `sheep-1`): 3 of 3 stars, badge, +25 coins; the field list shows field 24 saved, field 25 open, field 26 locked, 25 coins (scrolls to the tiles first) | Done |
| `two-sheep-field-8.yaml`: open field 26 (field-08) with `startField: 26`, targets 15 and 19, sheep 1 selected; play par `1R 1U 0D 0U 0R 0L 0D 0L 0U 0R 0L 0D 0R`, switching sheep by swipe start, a label check after every move; cleared card with 3 of 3 stars, badge and +25 | Done |
| `two-sheep-threshold.yaml`: on field 24 (field-06), from grass a 3% swipe (11-13 pt) does nothing and a 5% swipe (19-22 pt) moves the selected sheep; from `sheep-1` a 3% swipe selects it without a move and a 5% swipe moves it; a long press on a sheep changes nothing. Then field 1's par `U L D R U` as five back-to-back swipes with no waits clears it at par (rapid swipes, owner condition on the T5 decision; a touch within about 16 ms of a lift is a known, accepted gap) | Done. Probe start points are shared screen percentages (x 43%; `sheep-1` y 71%, `cell-2-2` y 49%), measured on the SE and computed for the Pro Max; see the flow header |
