# Delivery workflow

How Claude Code delivers changes to Lamb Chomp. Adapted from the Tripod workflow, with the gates made mechanical.

## Commands

Run these in Claude Code from the main checkout:

| Command | Use it for |
|---|---|
| `/deliver-feature <request>` | A new feature or change |
| `/fix-bug <report>` | A bug |
| `/new-levels <brief>` | New levels, e.g. `/new-levels world 3 mud, 18 levels` |
| `/<command> resume <slug>` | Continue a run after a break or a new session |

Each run works in its own git worktree at `~/Projects/lamb-chomp-worktrees/<slug>` on branch `feature/<slug>` or `fix/<slug>`, so parallel runs and your own checkout never collide. Run state lives in that worktree's git-ignored `.delivery/` folder: `state.md` (current step, flags, retry counts, Known issues), `spec.md` or `bug.md`, `plan.md`, `verify.md`, `review.md`, `gate.json`, and `evidence/` (screenshots, Maestro output).

## The graph

```mermaid
flowchart LR
  Setup --> Spec --> G1{You approve} --> Plan --> Implement --> Verify --> Review --> G2{You approve} --> PR --> Stop
  Verify -- FAIL --> Implement
  Review -- important code finding --> Implement
  Review -- design or spec finding --> Plan
```

- **Spec approval** can be skipped only for a UI-only change with no other impact flags, when you asked for a non-stop run.
- **Retry caps:** 2 Verify→Implement loops and 2 Review→Implement loops. After that, Claude stops and shows you the evidence.
- **PR, then stop.** Claude never merges, force-pushes, publishes an EAS build, or submits to a store.

Bug variant: Setup → Reproduce + root cause (a failing test first) → risk gate (asks you if the fix touches `save`, `economy` or `native`, or changes intended behavior) → Fix → Verify → Review → your approval → PR.

Levels variant: Setup → Brief → Generate candidates → Solver-verify and score → **you hand-pick** from a shortlist → write levels → Verify → Review → your approval → PR.

## Gates and how they are enforced

| Gate | Enforced by |
|---|---|
| Typecheck, lint, Jest, level gate (every level solvable, stored par = true minimum), economy gate | `npm run gate`, which writes `.delivery/gate.json`. CI should run the same checks on the PR. |
| Verification was done, and passed | The `feature-verifier` subagent writes `verify.md` with `Overall: PASS` and `Commit: <sha>`. |
| Independent review approved | A fresh `feature-reviewer` subagent writes `review.md` with `Verdict: APPROVE` (zero `important` findings) and `Commit: <sha>`. |
| Nothing changed after verify and review | A PreToolUse hook blocks `gh pr create` unless both files carry those lines, both shas equal the current `HEAD`, and the working tree is clean. |
| Nothing lands on `main` without you | You merge the PR. Branch protection on GitHub is the server-side backstop (see below). |

The orchestrating Claude is not allowed to verify or review its own work; that happened once in Tripod and is why the hook exists. Any commit after Verify or Review means both are run again.

Verification evidence uses fixed statuses: `PASS`, `FAIL`, `PRE-EXISTING` (only after reproducing the same failure on an `origin/main` base worktree), `CARRIED` (unchanged code, earlier result), `NOT RUN`, `MANUAL` (physical-device feel, Android, store steps). Problems found but not fixed go into a Known issues list, which is shown at the PR gate and copied into the PR body.

Tests are protected: every new guarding test is proved by removing the code it guards and watching it fail, and no test, gate script or golden fixture may be weakened to get a pass.

## Impact flags

Set at spec time; each adds required checks. Full list in `.claude/skills/deliver-feature/references/lambchomp-risks.md`.

| Flag | Means | Extra checks |
|---|---|---|
| `rules` | Changes the pure rules module in `src/game/` | Golden replays, prototype parity, fast-check properties. Core rules need your approval. |
| `levels` | Changes levels or the solver | `npm run gate:levels`; worlds of 15–20 each introduce one component |
| `ui` | Screens, gestures, animation | Maestro flows and screenshots on iPhone SE and Pro Max, swipe feel, 60fps sanity |
| `economy` | Coins, shop, ads, purchases | Economy gate and coin balance sim; rewarded hint ads only, no interstitials |
| `save` | Anything persisted | Migration test: previous version's progress and coins still load; upgrade-install check |
| `native` | Expo config, plugins, native packages, EAS | `npx expo-doctor`, `npx expo prebuild --clean`, simulator build |

## How Verify runs the app

The verifier runs `npm run gate`, builds a Release build with `npx expo run:ios --configuration Release`, installs it on two simulators the run creates for itself (iPhone SE and a Pro Max), runs every flow in `.maestro/`, and saves screenshots to `.delivery/evidence/`. Details: `.claude/skills/deliver-feature/references/native-verification.md`.

Maestro's XCTest driver used to hang for hours in some runs (#26). Six rules keep a hang down to minutes:

- **Time limits:** every Maestro run goes through `scripts/maestro-flow.sh` (one flow) or `scripts/maestro-suite.sh` (all flows). Each attempt has a hard limit. After a hang, the driver processes are killed and the flow is rerun once.
- **Fresh simulators:** the run's simulators are deleted and recreated before every Verify.
- **Reduce Motion:** the run's simulators have Reduce Motion on, so the selected sheep doesn't bob on every screen. One flow runs with the bob on.
- **Stall watch:** while a subagent works, the orchestrating Claude watches for 15 quiet minutes and then steps in: the whole worktree during Implement, `.delivery/` during Verify.
- **No sleep:** the Mac is kept awake (`caffeinate`) during simulator work, because macOS `timeout` stops counting while the Mac sleeps (#29). Leave the lid open during a long Verify.
- **Boot hangs:** a fresh simulator sometimes hangs at boot. `bootstatus` runs under a time limit, and Claude asks you before restarting the simulator service.

## Run hygiene (lessons from Worlds 3–5, #12, #36, the cleanup batch and the coin shop)

- **No open-ended waits.** Every subagent wait has a time limit, and agents finish all background jobs before reporting. A wait for a log line that never came once ran for 10 days.
- **No workarounds for refusals.** An agent follows a refusal's own instructions (such as splitting a compound command) and otherwise stops and reports, never getting the refused effect another way.
- **No closing keywords in commits.** Issues are named in the PR body only. A commit's "Closes #24" closed a partly done issue on merge.
- **One gate at a time.** Parallel implementers run only targeted tests, and Claude runs `npm run gate` once when they are done.
- **`Notes for review`** in `state.md` lists every change to an existing test, with its reason, for the reviewer and the PR body.
- **Carried device checks.** A re-Verify may carry the Perf Monitor reading, upgrade checks, device reproductions and clips only when the app's JavaScript is byte-identical and no native input changed, and the report must show both proofs.
- **Cleanup deletes the run's Xcode DerivedData** (about 3 GB per build) as well as its simulators and worktrees.
- **Maestro limits** that rule out some checks are listed in `.maestro/README.md`.

## Still manual

- **Install Maestro** (and Java 17+): `brew tap mobile-dev-inc/tap && brew install mobile-dev-inc/tap/maestro`. Until it is installed, Verify reports `BLOCKED`. Homebrew's `openjdk@17` is keg-only. If you skip its `sudo ln` step, Claude runs Maestro with `JAVA_HOME=/opt/homebrew/opt/openjdk@17`.
- **Free disk space:** Setup stops and asks if less than 15 GB is free, because the native builds need about 10–15 GB.
- **One simulator at a time:** a run boots only one of its two simulators at a time (SE first, then the Pro Max).
- **Xcode simulator runtimes** for an iPhone SE and a current Pro Max.
- **GitHub branch protection on `main`:** require a PR, passing CI, and no force-pushes. The hook only guards Claude's own `gh pr create`; branch protection guards everything else.
- **`gh auth login`** so Claude can open PRs.
- **Merging,** EAS builds, TestFlight and store submission.
- **Feel on a real phone:** swipe feel and frame rate are `MANUAL` checks for you at the PR gate.
- **Cleanup** after merge: ask Claude to clean up the run (removes the worktree and the run's simulators), or `git worktree remove ~/Projects/lamb-chomp-worktrees/<slug>`.
