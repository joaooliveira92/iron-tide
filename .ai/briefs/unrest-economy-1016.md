# Task brief: unrest drives growth, colony income and the research cap (S-3 economy)

```yaml
task:
  id: "#1016"
  objective: "A nation in sustained unrest grows slower, loses colony income and has a lower research cap, visible on the Treasury screen; colonies pay time-decaying income from possession values"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-1016-unrest-economy"
  worktree: ".worktrees/feat-unrest-economy"
  machine: "cloud container"
  thread: "claude.ai/code session_01RLaaw7h2WEECHspyT9bgpP"
  model: "claude-sonnet-5-5"
  risk: "high"
  pull_request: "#1279"
  pr_authorized: true
  merge_authorized: true
  validation:
    - "pnpm verify:affected"
    - "pnpm preflight"
    - "pnpm test:scripts"
    - "pnpm check"
```

## Problem

Unrest only strikes (lower rate) and triggers revolution (#996). Growth, colony decay and the 12% research cap ignore it (#1016). Colony income exists as dormant machinery (#1104) with no authored values, and the outlook and Treasury never showed it (#1150). Decision #1106 asked whether unrest should drag the economy beyond the budget brake.

## Evidence

Issues #1016, #1104, #1150, #1106; Discussions 1102 and 1140; manual p.12-17 (growth 3-5 percent, colonies add to the budget and decay over time, 12 percent research cap) and p.62 (unrest consequences).

## Constraints and non-goals

- No new state: drag is computed from stored `unrest` plus ruleset values. `monthly_revenue` runs before `unrest`, so the drag reads last month's closing level; no phase moves.
- One cap share is shared by command validation, the research phase and the outlook.
- All values PROVISIONAL (BALANCE_TARGET / LOW) and tunable; deleting the unrest `economy` block restores brake-only behaviour.
- Non-goals: social programmes, per-nation drag, new unrest drivers.

## Decision (#1106)

Yes, tunable, nearest manual p.62. Each unrest level above `startLevel` 3 cuts monthly growth increment 500 bp (floor 3000), colony income 800 bp (floor 2000) and the research cap share 600 bp (floor 4000, of the 1200 bp base).

## Acceptance criteria

- Compiled 1880 campaign month: a nation held at unrest 8 grows its base more slowly, books less `COLONY_INCOME` and has research clamped to a lower cap than a calm control (`packages/cross-process-test/test/unrest-economy-1880.test.ts`).
- Colony values authored on overseas possessions with provenance; colonyIncome section decays linearly to zero at about 1970.
- Treasury shows an Unrest drag readout (factors, colony decay, research cap share) with an explanation tree; the net tree has a colony income child.
- Reachability rows `unrest-economy-drag` and `colony-income-decay` with e2e steps.
- Replays re-recorded and approved with cause; no unexplained hash move.

## Approach

agent decides.

## Required tests

Campaign unit tests for the drag, growth increment scaling, colony factor and cap share; cross-process compiled-month test; Treasury readout test.

## Expected artifacts

PR #1279, reachability report, replay approvals.

## Delivery authority

- Pull request: draft at first push, ready when gates pass.
- Merge: not by the worker; the orchestrator merges into `dev` when green.
- High-risk: independent review before merge.

## Blockers that need a human

The permanent stop conditions in `AGENTS.md`. Sourcing the real values stays with #1165.

## Downstream work

Rollback: revert the PR merge range. Replay approvals are append-only; a revert restores the previous goldens with the previous approvals.

## Cleanup

`pnpm worktrees status feat-unrest-economy merged` after merge.
