# Task brief: author officers as content, slice 1 of #585

```yaml
task:
  id: "#585"
  objective: "Officer rosters come from authored 1880 content, compiled into NationState.officers, with the in-code generator deleted and no gameplay change"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-585-officers"
  worktree: ".worktrees/feat-officers"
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

`buildOfficerRoster` generates every nation's officers in code from hard-coded name tables, roster shapes and `skill = 30 + fnv(id) % 61`. Nothing comes from content, which breaks "numbers in content/balance data", and a nation without a table silently receives `FALLBACK_GIVEN` names.

## Evidence

Issue #585 (needs-info), its decision request comment, Part of #562. `packages/campaign/src/officers.ts`, `packages/campaign/src/nationCompilation.ts`. Divisions already reference officers by id (`commanderOfficerId`, for example `off_uk_9`).

## Constraints and non-goals

- Slice 1 only. The owner has not answered the slice 2 decision request on #585 (rank rules, traits, seniority, vocabulary Commodore versus Admiral). Do not implement rank rules, trait effects, promotion, retirement or death. Do not duplicate the decision request.
- Compiled 1880 rosters keep identical ids, names, ranks, skills and order, so no state, outcome or golden hash moves. A hash move without an understood cause is a stop condition.
- `traits` is deferred with slice 2: no trait vocabulary exists to validate it against, so authoring a free-form field now would invent one.
- Combat accuracy constants in `officers.ts` stay; battles stay dormant (#422).
- Provenance: values carried over from the retired generator are PROVISIONAL (`BALANCE_TARGET`, `LOW`), recorded with a decision comment on #585.

## Acceptance criteria

- Content schema `CampaignOfficerSchema` decoded strictly; `officers.ts` authored for all 14 nations; `pack.json` and the content lock carry it.
- Parity test from a fixture captured from the retired generator: compiled rosters identical.
- A nation with no authored officers fails with a compile diagnostic; `FALLBACK_GIVEN` and the generator are deleted.
- A division whose `commanderOfficerId` is not an authored officer of its nation fails with a diagnostic.
- Content bundle compatibility version bumped; bundle fixtures updated.
- Replay corpus re-recorded only if a content or bundle hash moves; one combined approval record states the cause.
- Reachability ledger evidence for `assign-or-relieve-officer` notes the content source. No new player-facing capability, so no new ledger row. The snap criterion (traits and rank on the card) belongs to slice 2: not run (blocked by the decision).

## Approach

agent decides.

## Required tests

Parity of compiled 1880 rosters against the fixture; schema strict decode; missing-officers diagnostic; unknown commander diagnostic; per-nation count and rank shape retained.

## Expected artifacts

PR (draft), decision comment on #585.

## Delivery authority

- Pull request: `draft at first push`; the agent does not mark it ready.
- Merge: `not authorized`.
- High-risk: independent review required before `ready-to-merge`.

## Blockers that need a human

Slice 2 decision on #585. A golden hash moving without an understood cause.

## Downstream work

Slice 2 after the owner decides: rank table in ruleset data, an assignment refusal reason, trait fields on `Officer`, `pnpm snap` evidence.

## Cleanup

Set the closed state with `pnpm worktrees status feat-officers merged|rejected|archived` after merge.
