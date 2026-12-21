# Task brief: officer rank rules and traits, slice 2 of #585

```yaml
task:
  id: "#585"
  objective: "Assigning an officer is refused when the officer rank is below the manual-derived minimum for the division, and officers can carry authored traits with PROVISIONAL declared modifiers, without moving any compiled 1880 outcome"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-585-officers-slice2"
  worktree: ".worktrees/feat-officers-2"
  machine: "cloud container"
  thread: "claude.ai/code session_01RLaaw5YYyQJGhpbrMjkjDL"
  model: "claude-sonnet-5-5"
  risk: "high"
  pull_request: null
  pr_authorized: true
  merge_authorized: false
  validation:
    - "pnpm verify:affected"
    - "CI=true pnpm preflight"
    - "pnpm test:scripts"
    - "pnpm check"
```

## Problem

Slice 1 moved rosters into content but rank is still display-only: any officer can command any division, and nothing differentiates officers beyond one number. The playtest complaint (officers are interchangeable) stands.

## Evidence

Issue #585 and its owner-delegated decision (comment 7896474011): Option A. Manual pp.56-58: a Commander commands a CL or a division of DD; a Captain a CA, B, BB, BC, CV, CVL or a division of DD; a Rear Admiral a division of CL or heavier; no commanding officers for individual destroyers. Characteristics named in the manual: ROF enthusiast, gunnery expert, aggressive or timid, loose cannon. Code: `packages/phase-engine/src/commands.ts` (`applyOfficerCommand`), `packages/commands/src/divisionValidation.ts`, `apps/desktop/src/main/commands/divisionCommands.ts`.

## Constraints and non-goals

- Option A only: rank-to-command refusal with a `_tag`-discriminated reason, traits as content limited to the manual's named set, declared PROVISIONAL modifiers in ruleset data.
- No promotion, retirement, hidden ability, rank rename or seniority (Option B, a separate epic tied to #563). Keep CAPTAIN, COMMODORE, REAR_ADMIRAL; the rank table is expressed over them in ruleset data and recorded in a decision comment on #585.
- No existing officer receives a trait: which officer gets which trait is unsettled and would move compiled state. Compiled rosters stay byte-identical (`traits` omitted when absent).
- The refusal gates assignment only. Seeded divisions and later reorganisation are not re-validated; an audit test proves every seeded 1880 commander already satisfies the table.
- Only existing combat hooks consume modifiers (accuracy); the other declared modifiers have no consumer because battles stay dormant (#422).
- All values PROVISIONAL (`BALANCE_TARGET`, `LOW`).

## Acceptance criteria

- Assigning an officer below the minimum rank for the division (flagship canonical type, ship count) is refused with `OFFICER_RANK_INELIGIBLE` and a tagged reason, in the engine apply step and the desktop command pre-check.
- `CampaignOfficerSchema.traits` decodes strictly (five literals, no duplicates, not AGGRESSIVE with TIMID); compiled officers carry traits only when authored.
- Rank table and per-trait modifiers live in the `fleetManagement` ruleset section; a trait changes only its declared modifier.
- Traits and rank show on the officer card; `traits` survives snapshot clone, persistence and the IPC schema.
- Deterministic: no RNG, sorted iteration, replay corpus unchanged or one combined approval record stating the cause.
- Content bundle compatibility version bumped; parity test against the slice 1 roster fixture.
- Reachability ledger evidence for `assign-or-relieve-officer` updated; `pnpm snap` run if a display allows, else recorded as not run.

## Approach

agent decides.

## Required tests

Rank table cases (single heavy ship, multi-ship heavy, DD division, single DD); seeded 1880 audit; trait schema decode; trait modifier isolation; clone and persistence round trip; desktop pre-check; card rendering.

## Expected artifacts

Draft PR, decision comment on #585.

## Delivery authority

- Pull request: `draft at first push`; the agent does not mark it ready.
- Merge: `not authorized`.
- High-risk: independent review required before `ready-to-merge`.

## Blockers that need a human

A golden hash moving without an understood cause; seeded rosters needing to change.

## Downstream work

Option B (hidden ability, promotion, prestige cost of relief) as a separate epic tied to #563; any Commodore versus Admiral rename as an owner-approved migration.

## Cleanup

Set the closed state with `pnpm worktrees status feat-officers-2 merged|rejected|archived` after merge.
