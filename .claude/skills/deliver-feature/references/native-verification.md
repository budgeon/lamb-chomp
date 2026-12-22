# Native Verification

Unit tests and gates prove rules and data. This pass proves the app builds, launches, and plays on an iOS Simulator at real screen sizes.

## One-time setup (user)

- Xcode with an iOS Simulator runtime: `xcode-select -p`, `xcrun simctl list runtimes`.
- Java is required by Maestro: `java -version` (17+). Homebrew's `openjdk@17` is keg-only, so system `java` does not find it unless you run the `sudo ln -sfn …` step from its caveats. Without that step, Maestro works only when `JAVA_HOME=/opt/homebrew/opt/openjdk@17` is set.
- Maestro: `brew tap mobile-dev-inc/tap && brew install mobile-dev-inc/tap/maestro`, or `curl -fsSL "https://get.maestro.mobile.dev" | bash`. Check with `maestro --version`.

If any of these is missing, Verify is `BLOCKED`. Ask the user; do not try to work around it.

## Environment preflight (orchestrator, at Setup)

Record results in `state.md` under `## Environment`. Run the preflight before Spec, so a missing tool or a full disk is raised at the start of a run and does not stop it partway through.

1. **Disk:** `df -h /System/Volumes/Data`. A prebuild, a Debug build and a Release build together need about 10–15 GB. If less than 15 GB is free, stop and ask the user to free space. When the disk is full, subagents' shells fail (ENOSPC) and builds fail partway through.
2. **Tools:** `xcrun simctl help >/dev/null`, then `maestro --version`. If Maestro prints "Unable to locate a Java Runtime", try `JAVA_HOME=/opt/homebrew/opt/openjdk@17 maestro --version` (or `JAVA_HOME=$(/usr/libexec/java_home -v 17)`). If that works, record the exact `JAVA_HOME=…` prefix in `state.md` and include it in every Maestro command you give a subagent. If nothing works, ask the user to install Java 17+ now.
3. **Run simulators:** create this run's own devices so parallel runs never install over each other (every build uses bundle id `com.lambchomp.app`):

   ```bash
   xcrun simctl list devicetypes | grep -E "iPhone SE|Pro Max"
   xcrun simctl create "lc-<slug>-se" "iPhone SE (3rd generation)"
   xcrun simctl create "lc-<slug>-max" "<newest iPhone Pro Max device type>"
   xcrun simctl boot <se-udid>
   open -a Simulator
   ```

   Record both UDIDs. Never use, erase, or shut down a simulator this run did not create.

   **After every boot, turn on Reduce Motion, wait, and warm up before any Maestro run that counts.**
   - Run `timeout 300 xcrun simctl bootstatus <udid> -b`, which returns once the simulator has finished booting. A freshly created iOS 26.5 simulator often hangs on the Apple logo (seen on 2, 10 and 21 Dec 2026). If the time limit hits, take a screenshot (`xcrun simctl io <udid> screenshot …`) to confirm the hang, then **ask the owner** before restarting the service, because it interrupts every simulator on the Mac: `xcrun simctl shutdown <udid>`, `killall -9 com.apple.CoreSimulator.CoreSimulatorService`, then boot again. It has booted within a minute every time. "Data Migration Failed" from `bootstatus` is harmless.
   - Turn on Reduce Motion before the app's first launch on that boot. Reanimated reads the setting at launch, so it must already be on:

     ```bash
     xcrun simctl spawn <udid> defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
     ```

     This stops the selected sheep's endless idle bob (`Sheep.tsx` honours `useReducedMotion`). Maestro waits for the screen to settle after each command, and on a screen that never stops moving its XCTest driver stalled for minutes to hours (#26). One counted flow runs with the bob on: see "Bob check" under Required checks.
   - Install the app and run the throwaway warm-up. `scripts/maestro-suite.sh` does this itself; otherwise run `scripts/maestro-flow.sh <udid> .maestro/smoke.yaml <scratchpad-dir>`. Its result does not count. On a cold boot the first Maestro session also starts its XCTest driver, and in the field-one-swipe run that first query timed out after 100 s on the Pro Max even though the app was fully drawn.

   **Only one simulator is booted at a time.** Boot only the SE at Setup and leave the Pro Max shut down. Each stage finishes its SE work, shuts the SE down (`xcrun simctl shutdown <se-udid>`), and only then boots the Pro Max. Both screen sizes are still covered, one after the other. Include this rule in every subagent prompt that touches a simulator.
4. **Metro port:** Debug builds load JS from Metro. Pick a free port from 8090–8199 (`lsof -nP -iTCP:<port> -sTCP:LISTEN`); 8081 belongs to the user. The orchestrator starts and stops Metro and records its PID. Subagents reuse it and never start another. Start it in the background from the worktree:

   ```bash
   env -u CI npx expo start --port <port> > .delivery/evidence/metro.log 2>&1
   ```

   Do **not** set `CI=1` to make it non-interactive: in CI mode Metro turns off its file watcher ("reloads are disabled"), so files created after it starts fail with "Unable to resolve". Check that it is serving with `lsof -nP -iTCP:<port> -sTCP:LISTEN -t`.
5. **Point the Debug app at the run's Metro port.** Without `expo-dev-client`, a Debug build ignores `--port` and the `__expo_url` deep link, and looks for Metro on 8081 ("No script URL provided"). Set the app's own default on each run simulator before its first Debug launch, and again if the app is uninstalled:

   ```bash
   xcrun simctl spawn <udid> defaults write com.lambchomp.app RCT_jsLocation "localhost:<port>"
   ```

   The setting survives `launchApp: { clearState: true }`. Release builds embed their bundle and ignore it.

## Builds

`/ios` is generated by prebuild and git-ignored. `npx expo run:ios` prebuilds if needed, compiles, installs, and launches.

- **While coding (Debug):** `npx expo run:ios --device <udid> --port <port>`, with the orchestrator's Metro already running and `RCT_jsLocation` set (preflight step 5). Do one build, then iterate through Metro reloads, not rebuilds.
- **Maestro against a Debug build:** write `--test-output-dir` (and any screenshots) under `.delivery/evidence/` or outside the worktree, never anywhere else in it. Metro watches the worktree, and a new file there can reload the app and reset the field mid-flow. `metro.config.js` blocks `.delivery/`, so Metro neither watches nor serves it. Release runs are not affected.
- **For Verify (Release):** after the code is committed, build without Metro or the dev overlay, which otherwise rebuilds mid-run and can show a red-box error:

  ```bash
  npx expo run:ios --configuration Release --device <se-udid> --no-bundler
  ```

  Later, after the SE is shut down and the Pro Max is booted, install the same `.app` on the Pro Max with `xcrun simctl install <max-udid> <path-to-.app>`. The build prints the path, under `ios/build/` or DerivedData (`Build/Products/Release-iphonesimulator/LambChomp.app`). Rebuild after every commit.

- **Prebuild and `package.json`:** prebuild rewrites the `ios` and `android` scripts to `expo run:ios` / `expo run:android`. The repo now stores them in that form, so a build leaves the tree clean. If `git status` shows `package.json` after a build, check the diff before restoring it.
- **"Simulator app did not open fast enough":** `expo run:ios` can print this and exit 1 after `Build Succeeded`. Run `open -a Simulator` before building. If the error still appears after a successful build, the build is fine: install the `.app` with `xcrun simctl install <udid> <path-to-.app>` and launch it with `xcrun simctl launch <udid> com.lambchomp.app`.

If the project later adds `expo-dev-client`, Debug launches open the dev launcher first; Maestro flows must then open the dev server URL. Release builds are unaffected.

## Running Maestro

Never run bare `maestro`, and never wait on Maestro with `until ! pgrep -f …` loops: the loop's own command line matches the pattern, so it never ends. In past runs, Maestro calls with no time limit left subagents waiting for hours on a hung XCTest driver (#26). Always go through the wrappers, which find Java 17 themselves:

- **One flow:** `scripts/maestro-flow.sh <udid> <flow.yaml> <out-dir> [limit-seconds]`
  - Each attempt runs under `timeout -k 15 <limit>`, 240 s by default. The `-k` matters: in the #18 run, plain `timeout` sent SIGTERM and the Maestro JVM ran on for another 216 s.
  - Each attempt also runs under `caffeinate -i -s`, so the Mac cannot idle-sleep during a flow. macOS `timeout` counts only awake time: in the World 3 run the Mac slept mid-flow, the limit never fired, and one flow ran 1808 s (#29).
  - An attempt that still took more than its limit + 45 s (the Mac slept anyway, for example with the lid closed) is recorded as `SLEPT` and handled like a timeout.
  - After a timeout, `SLEPT` or a driver error (`DeviceUnreachable`, `Timed out while requesting screenshot`, and the like), the wrapper kills this simulator's leftover Maestro JVM, `xcodebuild test-without-building` process and on-device driver, then reruns the flow once. An assertion failure is not rerun.
  - Exit codes: `0` pass, `1` flow failed, `2` driver timeout or error on both attempts.
  - It appends one line per attempt to `<out-dir>/runs.tsv` (time, device, flow, attempt, result, seconds). The result is `PASS`, `FAIL`, `TIMEOUT`, `SLEPT` or `DRIVER`. Each attempt's Maestro output, `console.log` and `report.xml` go to `<out-dir>/<flow>/attempt<N>/`.
  - With the default limit its worst case is under 10 minutes, so it fits in one foreground Bash call. The bob check's 480 s limit does not: run that one in the background.
- **The whole suite:** `scripts/maestro-suite.sh <udid> <out-dir> [limit-seconds]`
  - Runs the uncounted warm-up, then every `.maestro/*.yaml` through `maestro-flow.sh`, one at a time, and prints a summary.
  - It takes longer than one Bash call allows (about 8 minutes on a healthy simulator), so run it in the background and read `<out-dir>/runs.tsv` as it grows.
- **Output** goes under `.delivery/evidence/` (or the session scratchpad for throwaway runs), never anywhere else in the worktree. Metro reloads the app when a watched file appears.
- **A flow that ends with exit `2` is `FAIL (driver timeout)`, with its logs as evidence.** It is not a code finding. The orchestrator recreates that simulator (see Fresh simulators) and reruns the flow once before deciding whether there is anything to fix.

## Fresh simulators for every Verify

Simulators that have been booted for many hours, or have run many Debug sessions, hang more often. Before installing the Release build for Verify, and again before every re-Verify, the orchestrator deletes the run's two simulators and creates new ones with the commands in preflight step 3. It then boots only the new SE, turns on Reduce Motion, sets `RCT_jsLocation` (step 5), and records the new UDIDs in `state.md`. Set Reduce Motion and `RCT_jsLocation` on the new Pro Max when it is first booted.

## Keep the Mac awake (orchestrator)

`maestro-flow.sh` keeps the Mac awake only while a flow runs. A Verify also has builds, installs, boots and screenshot steps between flows, and a Mac that sleeps between them resumes with stale simulators and drivers. Before handing simulator work to a subagent (Verify, on-device implementing, bug reproduction), start this in the background and stop it when the subagent reports:

```bash
caffeinate -i -s -t 14400   # no idle or system sleep for up to 4 hours
```

Verify runs have taken longer than 4 hours. Check that it is still running each time you re-arm the stall watch, and start it again if it has exited before the subagent reports.

`caffeinate` cannot stop a sleep the user asks for (closing the lid, Apple menu > Sleep). Tell the owner at the start of a long Verify to leave the lid open; `-s` only holds while the Mac is on mains power.

## Stall watch (orchestrator)

Arm every stall watch as a `Monitor` (it expires after at most 30 minutes; re-arm it until the subagent reports, then stop it). Use `find -mmin`; macOS `find` does not accept `-newermt "-15 minutes"`.

**During Implement** (and any other step where a subagent edits code, flows or scripts, on a simulator or not), watch the whole worktree, because implementers write code and flows, not evidence, and no `Overall:` line is ever written. Generated and dependency folders are skipped:

```bash
W=<worktree>
warned=0
while true; do
  if [ -z "$(find $W -mmin -15 -type f -not -path '*/node_modules/*' -not -path '*/.git/*' -not -path '*/ios/*' -not -path '*/android/*' -not -name metro.log 2>/dev/null | head -1)" ]; then
    [ $warned -eq 0 ] && echo "STALL: no worktree changes for 15 min ($(date +%H:%M))"; warned=1
  else warned=0; fi
  sleep 60
done
```

**During Verify and bug reproduction**, the orchestrator arms a `Monitor` that reports when nothing new has been written for 15 minutes, instead of trusting the subagent to report. Use `find -mmin`; macOS `find` does not accept `-newermt "-15 minutes"`:

```bash
D=<worktree>/.delivery
warned=0
while true; do
  if grep -qE "^Overall: (PASS|FAIL|BLOCKED)" $D/verify.md 2>/dev/null; then grep -E "^Overall:" $D/verify.md; exit 0; fi
  if [ -z "$(find $D/evidence $D/verify.md -mmin -15 -type f 2>/dev/null | grep -v metro.log | head -1)" ]; then
    [ $warned -eq 0 ] && echo "STALL: nothing new in .delivery for 15 min ($(date +%H:%M))"; warned=1
  else warned=0; fi
  sleep 60
done
```

A Monitor expires after at most 30 minutes; re-arm it until the subagent reports. On a stall, look at `ps` for long-running `maestro.cli.AppKt` or `xcodebuild test-without-building` processes on the run's simulators and at the newest evidence before deciding whether to step in.

## Required checks

Run from the worktree. Record every command with exit code. Work through one simulator at a time: do every SE check (steps 2–7, and the Perf Monitor check below if `ui` is flagged), shut the SE down, then boot the Pro Max, install the same `.app`, do the boot wait and warm-up from preflight step 3, and repeat steps 3–7 there.

1. `npm run gate`. Read `.delivery/gate.json`; each sub-gate (typecheck, lint, jest, levels, economy) gets its own status.
2. Release build, installed on each run simulator in turn. A build failure is `FAIL`.
3. Maestro, once per simulator, with Reduce Motion on (see Running Maestro):

   ```bash
   scripts/maestro-suite.sh <udid> .delivery/evidence/maestro-<se|max>
   ```

   Run it in the background and follow `.delivery/evidence/maestro-<se|max>/runs.tsv`. Record each flow's attempts, result and duration from `runs.tsv` in `verify.md`. Flows use `takeScreenshot`; screenshots land in each attempt's output directory. To look at one failure more closely, rerun that flow with `scripts/maestro-flow.sh`.

   **Bob check (SE only):** after the suite, turn Reduce Motion off (`xcrun simctl spawn <se-udid> defaults write com.apple.Accessibility ReduceMotionEnabled -bool false`). Run `scripts/maestro-flow.sh <se-udid> .maestro/two-sheep.yaml .delivery/evidence/maestro-se-bob 480` in the background; the flow relaunches the app, so the bob is back. The 480 s limit is for this check only (#51): Maestro calls a screen settled when two screenshots differ by at most 0.005%, which a bobbing drawn sheep almost never does, so most waits run to their 15 s cap. The flow took 301 and 312 s with the drawn sheep; report a time well above that. Then turn Reduce Motion on again. This is the only counted flow with the selected sheep bobbing. Apart from the limit, it is held to the same rules as any other flow.
4. Flow-specific checks for each AC. If a flow does not exist yet, write a run-only flow in `.delivery/flows/` (never in `.maestro/`, which is product code owned by the implementer).
5. Extra screenshots when needed: `xcrun simctl io <udid> screenshot .delivery/evidence/<ac-or-check>-<se|max>.png`.
6. Look at every screenshot. Check clipping, overlap, safe areas, unreadable text, and that the full paddock is visible on SE.
7. Crash and red-box check: `xcrun simctl spawn <udid> log show --last 5m --predicate 'process == "LambChomp"' --style compact | grep -iE "fatal|exception|crash"` (the process name comes from the generated Xcode project; confirm it in `ios/`). Any new crash is `FAIL`.

### Flag extras

- `save` upgrade check: in a base worktree, build `origin/main` in Release and install it; play a field (a Maestro flow is best); then `xcrun simctl install` the branch build over it without uninstalling, launch, and confirm stars and coins survived. Screenshot before and after.
- `native`: `npx expo-doctor`, `npx expo prebuild --clean`, then the build above. Revert any generated noise outside `/ios` and `/android`.
- `ui` swipe feel and 60fps: Perf Monitor in a Debug build for a frame-rate sanity check; feel on a physical device is `MANUAL` with exact steps.
  - **Who provides what:** the orchestrator keeps Metro running through Verify and gives the verifier its port and PID. The verifier never starts or stops Metro.
  - **When:** on the SE, after the Release checks and before shutting the SE down. Do one incremental Debug install (`npx expo run:ios --device <se-udid> --port <port>`; no `prebuild --clean`).
  - **How:** open the dev menu by sending a `devMenu` message to Metro's `/message` socket, turn on Show Perf Monitor, play the field's par solution, and screenshot after each swipe. Turn the Perf Monitor off afterwards. Record UI-thread and JS-thread fps.
  - A Perf Monitor reading taken before the commit under test can be `CARRIED` only under the bundle rule in "Re-verification after a fix".

## Pre-existing failures

Before reporting a product failure, check `origin/main`. Ask the orchestrator for a base worktree: `git worktree add --detach ~/Projects/lamb-chomp-worktrees/<slug>-base origin/main` then `npm ci`.

- Fails the same way on base and the change does not make it worse: `PRE-EXISTING`.
- Absent on base, or worse on the branch: `FAIL`.
- Not compared: say so. `PRE-EXISTING` is never assumed.

## Re-verification after a fix

- Always rerun `npm run gate`, the Release build, and the full `.maestro/` suite (plus the bob check) on both simulators. The orchestrator gives you freshly created simulators for every re-Verify.
- Rerun targeted checks for changed files and every AC they can affect.
- Carry other results only if their code is unchanged: label `CARRIED (<sha>)`. Never carry across a change to covered code.
- **Bundle rule.** Device-only results (the Perf Monitor reading, an upgrade install, a device reproduction, a MANUAL clip) may be carried only when both hold, and `verify.md` shows the proof of each:
  - **Native inputs unchanged:** `git diff --stat <old-sha>..<new-sha> -- app.json 'app.config.*' package.json package-lock.json eas.json plugins/ patches/ ios/ android/` exits 0 with empty output (record both). Keep the quotes: unquoted, zsh refuses the unmatched `app.config.*` glob before git runs, which prints nothing useful and must not be read as "no changes". A change there (bundle identifier, Info.plist, plugins, packages) alters the app outside the JS bundle, so never carry across it, and never when the run is `native`-flagged.
  - **JavaScript byte-identical** to the build that produced the result:
  - Compare `main.jsbundle` md5s when both builds came from the same path.
  - Otherwise export the plain bundle at both shas with `npx expo export:embed --platform ios --dev false --minify false` and compare those. Hermes embeds the input path, so the shipped `.jsbundle` md5 can differ for identical code.
  - Any difference means rerun the check.

## Progress

Append a timestamped line under `## Progress` in `verify.md` as each step starts and ends. Do not write an `Overall:` line until verification is finished, not even as a placeholder: the orchestrator's stall watch treats the first `Overall:` line as the result.

## Reporting

Statuses: `PASS`, `FAIL`, `PRE-EXISTING`, `CARRIED`, `NOT RUN`, `MANUAL`. `MANUAL` is allowed only for physical-device feel or performance, Android, and App Store/TestFlight steps. A required check that did not run fails verification. Use `BLOCKED` overall when a tool or environment is missing and no product failure was found.

`verify.md` must contain these exact lines, each on its own line, which the PR hook reads:

```text
Overall: PASS
Commit: <full 40-character sha from git rev-parse HEAD>
```

`Overall:` is `PASS`, `FAIL`, or `BLOCKED`. The sha is the commit that was built and tested. If the tree was dirty when you started, stop and tell the orchestrator instead of verifying.

## Cleanup (orchestrator)

After the owner merges or abandons the run, delete every Xcode DerivedData folder the run created. Each Release or Debug build leaves about 3 GB, and several skipped cleanups once left 13 GB free. Map each folder to its worktree and delete only those whose worktree no longer exists; keep the main checkout's:

```bash
bash -c '
W=$HOME/Projects/lamb-chomp-worktrees
for d in "$HOME"/Library/Developer/Xcode/DerivedData/LambChomp-*; do
  [ -d "$d" ] || continue
  w=$(/usr/libexec/PlistBuddy -c "Print WorkspacePath" "$d/info.plist" 2>/dev/null)
  case "$w" in "$W"/*) [ -e "${w%%/ios/*}" ] || rm -rf "$d";; esac
done'
```

It tests the worktree folder itself (`${w%%/ios/*}`), not the `.xcworkspace`, so a live run mid-`prebuild --clean` keeps its build folder.

Run it after `git worktree remove`, for the run's worktree and any base worktree.
