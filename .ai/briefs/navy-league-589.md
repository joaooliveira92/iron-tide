# Task brief: Britain's Navy League and the Kaiser's surplus-funds claim reach the player as event dilemmas

```yaml
task:
  id: "#589"
  objective: "A weak British navy draws a Navy League dilemma, and a Kaiser with a hoarded treasury draws a surplus-funds dilemma, both answered hawkish or dovish through the existing event dialog"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-589-navy-league"
  worktree: ".worktrees/feat-navy-league"
  machine: "cloud container"
  thread: "https://claude.ai/code/session_01RLaaw5YYyQJGhpbrMjkjDL"
  model: "Claude Sonnet 5.5, Claude Code"
  risk: "high"
  pull_request: null
  pr_authorized: true
  merge_authorized: false
  validation:
    - "pnpm verify:affected"
    - "CI=true pnpm preflight"
    - "pnpm test:scripts"
    - "pnpm check"
    - "replay corpus (pnpm replay:rebase, pnpm replay:fuzz record)"
```

## Problem

Nothing outside the player pushes on how much the navy is built or how the treasury is spent. Manual p.61 has the press and the navy league pressing a government that lets the navy look weak; manual p.13 has the Kaiser, Prime Minister or finance ministry claiming funds that sit idle.

## Evidence

- Issue #589 and its decision request: the owner chose Option A (comment 7892637501): reactive events through the events catalogue, no build quota, no banner, no new schema or phase, no Build-tab hint (Option C is not approved).
- Event plumbing is live: `applyEventsForMonth` (`packages/phase-engine/src/eventDraw.ts`), eligibility in `packages/campaign/src/eventDraw.ts`, gates in `packages/content-schema/src/event.ts`, dialog `shell/interruptions/DecisionDialog.tsx`, ledger row `national-events` is `reachable`.
- The existing gates cannot express "Britain only", "naval strength below rivals" or "treasury high"; they cover government type, era, tension, traits and flags.
- Naval strength is already measured as appropriation times income in `navalBudgetOf` (`packages/phase-engine/src/diplomacy.ts`) and compared by `navalRatioBp` (`packages/campaign/src/tensionDrift.ts`).

## Constraints and non-goals

- Optional gate fields on the existing event schema only: nation ids, a rival naval ratio, a treasury-to-income multiple. Existing events decode unchanged. No new phase, state field, banner or Build-tab hint.
- Every number is PROVISIONAL (BALANCE_TARGET, LOW confidence) in content.
- Kaiser event is gated to Germany; the nation id gate reads the compiled nation id.
- "Balance has been high for N months" has no state to read; the treasury multiple plus the event cooldown stands in for it, recorded as an interpretation on #589.

## Acceptance criteria

1. Schema: the three gates decode, reject bad values, and leave every existing event unchanged (parity from existing fixtures).
2. Engine: eligibility tests for each gate (met, not met, no rivals, zero income), and a phase-engine test that Britain draws the Navy League event when outbuilt and Germany the surplus event when flush, and neither otherwise.
3. Content: `navy_league_agitation` (uk) and `kaiser_surplus_funds` (germany) with hawk, dove and neutral answers, text keys in `ui/en-US.yaml`, provenance PROVISIONAL.
4. Reachable: the player answers both through the existing dialog; the `national-events` row note and evidence cover them.
5. Goldens regenerated with a stated cause (new events change the draw table); one combined approval record.
6. A decision comment on #589 lists every value and interpretation.

## Approach

`agent decides`. Smallest design: three optional gate fields evaluated in `eventIneligibleReason` with an extended context (own treasury and income, rival naval budgets from diplomatic partners), two catalogue entries.

## Required tests

Schema gate tests, `eventDraw` eligibility tests, a phase-engine draw test, compiler diagnostics for malformed gates, replay stability.

## Expected artifacts

PR into `dev`, #589 decision comment, regenerated goldens and approval record, event catalogue balance report if the gate requires it.

## Delivery authority

- Pull request: draft at first push; not marked ready by this worker.
- Merge: not authorized.
- High-risk: independent review required before ready-to-merge.

## Blockers that need a human

The permanent stop conditions in `AGENTS.md`; additionally, work needing a build quota, banner or Build-tab hint (Option B or C).

## Downstream work

Implement, test, validate, open draft PR, supervise CI to a terminal state.

## Cleanup

`pnpm worktrees status navy-league merged|rejected|archived` after merge; prune the worktree.
