---
name: deliver-feature
description: Deliver a Lamb Chomp feature through a gated graph (spec, impact routing, plan, implement, verify, review, PR) using focused subagents. Run with /deliver-feature <feature request>, or /deliver-feature resume <slug>.
argument-hint: <feature request> | resume <slug>
disable-model-invocation: true
---

# Deliver Feature

Request: $ARGUMENTS

You are the orchestrator. You own the graph state, the worktree, the simulators and Metro processes, and the conversation with the user. Subagents do the specialist work. Each starts with no memory of this conversation, so pass it the worktree path and the files it needs.

## Graph

```text
Setup → Spec → [approve] → Plan → Implement → Verify → Review → [approve] → PR → stop
                             ↑        ↑          │        │
                             │        ├─ FAIL ───┘        │
                             │        └─ important code ──┤
                             └──── design/spec finding ───┘ (spec wrong → user)
```

Merging is outside the graph. The user merges.

## Verify and Review are not yours to do

Verify MUST be done by the `feature-verifier` subagent and Review MUST be done by a fresh `feature-reviewer` subagent. Never write, edit, or "fix up" `verify.md` or `review.md` yourself, and never summarize your own test run as verification. A previous run skipped the verifier and that is the failure this rule exists to stop.

The gates are mechanical:

- `npm run gate` runs typecheck, lint, Jest, the level gate, and the economy gate, and writes `.delivery/gate.json`. The verifier runs it.
- A PreToolUse hook blocks `gh pr create` unless `.delivery/verify.md` contains `Overall: PASS`, `.delivery/review.md` contains `Verdict: APPROVE`, both contain `Commit: <full HEAD sha>` matching current `HEAD`, and the working tree is clean.

So the code must be committed before Verify. Any new commit after Verify or Review (a fix, a rebase, a typo) makes both stale: run Verify and a fresh Review again. Do not try to get around the hook.

## State

Keep run state in `<worktree>/.delivery/` (git-ignored):

- `state.md`: current node, impact flags, retry counts, decisions, environment (simulators, Metro port and PID), `## Notes for review` (every change to an existing test or fixture, with its reason, for the reviewer and the PR body), `## Known issues`
- `spec.md`, `plan.md`, `verify.md`, `review.md`, archived `review-<n>.md`
- `gate.json`, `evidence/` (screenshots, Maestro output, logs)

Update `state.md` after every transition. For `resume <slug>`, read `~/Projects/lamb-chomp-worktrees/<slug>/.delivery/state.md`, check `git log -1` against any `Commit:` lines, and continue from the recorded node.

## Nodes

### 1. Setup

1. Confirm the main checkout is clean and run `git fetch origin`.
2. Pick a short kebab-case slug.
3. `git worktree add -b feature/<slug> ~/Projects/lamb-chomp-worktrees/<slug> origin/main`
4. Switch the session into it with the `EnterWorktree` tool (`path: ~/Projects/lamb-chomp-worktrees/<slug>`, expanded to an absolute path). From here on, every command runs in the worktree without a `cd`.
5. `npm ci` in the worktree, then create `.delivery/state.md`.
6. Run the environment preflight in `references/native-verification.md` (disk, Xcode, Maestro and Java, run simulators with only the SE booted, Metro port and the Debug app's Metro setting). Raise every failure with the user now, before Spec.

Worktrees keep parallel runs and the user's checkout apart. Keep them outside `~/Documents` (iCloud eviction corrupts git).

The session must be in the worktree, not just `cd`-ing into it: the PR hook reads `.delivery/` from the session's working directory, so `cd <worktree> && gh pr create` from the main checkout is blocked even with valid evidence. On `resume <slug>`, enter the worktree the same way before anything else.

### 2. Spec (`feature-spec`)

It writes `.delivery/spec.md` with acceptance criteria and impact flags from `references/lambchomp-risks.md`. Show the user a short summary, the ACs, the flags, any layout options, and open questions.

**Gate:** wait for approval or amendments. Skip only when all hold: the only flag is `ui`, and the user asked for a non-stop run. If `rules` is flagged and the change alters a core rule in `CLAUDE.md`, the owner must approve explicitly even in a non-stop run.

### 3. Plan (`feature-planner`)

It writes `.delivery/plan.md`: ordered tasks with files, dependencies, tests, and the checks each flag requires. Record the routing in `state.md`.

### 4. Implement (`feature-implementer`)

One implementer per task in dependency order. Run tasks in parallel only when the plan marks them `parallel_safe` and files do not overlap. Tell parallel implementers that others share the worktree, so they run only targeted tests and never `npm run gate` (concurrent gates clash). When all tasks are done, run `npm run gate` yourself once, add any existing-test changes the implementers report to `## Notes for review`, then commit on `feature/<slug>` (local only, no push) so Verify and Review have a sha to pin.

Commit messages never use GitHub closing keywords (`Closes`, `Fixes`, `Resolves` #N): on merge they close the issue even when the work only partly covers it. Name issues in the PR body instead, where the owner can see and edit them.

While an implementer works, keep a stall watch on the whole worktree (`.maestro/`, `scripts/`, `src/`, `.delivery/`), not only `.delivery/evidence/`: implementers write flows and code, not evidence.

### 5. Verify (`feature-verifier`)

Before it starts:
1. Delete and recreate the run's two simulators, then boot the new SE with Reduce Motion on and `RCT_jsLocation` set ("Fresh simulators for every Verify" in `references/native-verification.md`). Do this before every Verify and re-Verify, and record the new UDIDs in `state.md`.
2. Have a stable Release build of the committed sha installed on the new SE.

Give the verifier:
- the sha and the `.app` path
- both simulator UDIDs and the one-simulator-at-a-time order
- the Metro port and PID
- after a fix loop, the files changed since the last verify
- the rule that every Maestro run goes through `scripts/maestro-flow.sh` or `scripts/maestro-suite.sh`

If `ui` is flagged, keep Metro running through Verify: the verifier needs it for the Debug Perf Monitor check.

While the verifier runs, keep the stall watch from `references/native-verification.md` armed (re-arm it every 30 minutes), and keep the Mac awake with `caffeinate` ("Keep the Mac awake" in the same file). Do the same while an implementer or investigator works on a simulator.

- `Overall: PASS`: go to Review.
- `Overall: FAIL`: send the failures to an implementer, commit, verify again. A flow that is only `FAIL (driver timeout)` is not a code failure: recreate that simulator and have the verifier rerun the flow once before starting a fix loop.
- Only `PRE-EXISTING` failures: add them to Known issues and go to Review. Ask the user only if fixing one is needed for the feature to work.
- `Overall: BLOCKED`: stop and ask the user. A missing tool or broken environment is not a code problem.

### 6. Review (`feature-reviewer`)

Archive any earlier `review.md` as `review-<n>.md` first. Spawn a fresh reviewer that did not write the code.

**Severity rule:** `important` means a defect this change introduces or makes materially worse, or an unmet AC, with a concrete reachable scenario. Untouched defects that exist the same way on `origin/main` are `pre-existing`: add them to Known issues.

- `Verdict: APPROVE` (zero `important` findings): go to the PR gate.
- `important` findings routed `implement`: Implement → commit → Verify → fresh Review.
- Findings routed `plan` or `spec`: back to Plan, or to the user if the spec itself is wrong.

### 7. PR

**Gate:** show the user the diff summary, `gate.json` result, verification evidence with screenshot paths, the review verdict, any `MANUAL` checks with steps, Known issues, and release notes (EAS build or store steps if `native`). Wait for approval.

After approval, confirm the session is in the worktree, the tree is clean, and `HEAD` matches both `Commit:` lines. Then push `feature/<slug>` and run `gh pr create` into `main`. The PR body covers summary, acceptance evidence, risks, Known issues, and release steps, and follows the repository's attribution instructions. Report the PR URL and CI status, then stop.

## Known issues

Keep `## Known issues` in `state.md` for problems found but not fixed: `PRE-EXISTING` failures and out-of-scope findings. For each: what happens, how it was found, reproduced or only read in code. At the PR gate, list them and offer to file each as a GitHub issue (only with approval). List them in the PR body either way, because `.delivery/` dies with the worktree.

## Retry limits

**2** Verify-to-Implement loops and **2** Review-to-Implement loops per run. At a limit, or when the same failure repeats, stop and give the user the evidence and a recommendation.

## Rules

- Never merge, force-push, publish an EAS build, or submit to a store from this workflow.
- Never weaken, skip, or delete a test to get a pass. A test that is truly wrong needs a reason in `state.md` and a mention at the PR gate.
- Every new guarding test is proved: remove the code it protects, see it fail, restore exactly.
- Report checks that did not run as `NOT RUN`, never as passed.
- At cleanup (after the user merges or abandons): stop Metro and `caffeinate`, and delete the run's simulators. Then leave the worktree with `ExitWorktree` (`action: keep`, because it was entered by path), remove the worktree and any base worktree with `git worktree remove`, delete the local branch (and the remote branch only after a merge; for an abandoned run, ask the owner, because deleting it closes any open PR and removes the only remote copy), and delete the run's Xcode DerivedData folders ("Cleanup" in `references/native-verification.md`). Each Release build leaves about 3 GB there, and a skipped cleanup filled the disk to 13 GB free.
