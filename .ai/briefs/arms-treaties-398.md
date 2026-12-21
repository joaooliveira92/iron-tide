# Task brief: arms limitation treaties and disarmament conferences (W-4)

```yaml
task:
  id: "#398"
  objective: "From 1906 a conference can ratify an arms treaty that caps class displacement and calibre, cancels non-compliant builds with salvage, lets non-liberal nations cheat covertly and be exposed, and expires or collapses with a rearmament alert"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-398-arms-treaties"
  worktree: ".worktrees/feat-arms-treaties"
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

The campaign has no arms control. Naval powers never negotiate limits, so build races are unbounded and the manual's treaty rules (pp.65-66) are missing. Spec issues #399 to #403 are closed; nothing implements them.

## Evidence

Issues #398 (map), #399 to #403 (decisions), the research note on #398, manual pp.65-66. The earlier brief at this path was lost with its worktree and never reached git history (`git log --all -- .ai/briefs/arms-treaties-398.md` is empty); this brief is written fresh from the issues, not recreated from the filename.

## Constraints and non-goals

- #398 lists engine code as out of scope of the planning map; the coordinator's task overrides that line.
- Out of scope: UI, AI voting, alliances, post-1939 treaties.
- Determinism: integer units (displacement kg, calibre um, shares bp), no new phase, `TURN_PHASES` unchanged; the treaty step runs inside `resolve_diplomacy`.
- Year gate and absent-treaty checks run before any RNG draw so the 1880 replay corpus is untouched by behaviour.
- `PoliticalState.activeTreaty` is optional and absent at compile time.
- New player-facing capability has no desktop path: ledger row `arms-treaty` is dormant-by-decision citing #398.

## Interpretations (routine, recorded in the #398 decision comment)

- Signatories: every playable and AI nation. Ratification is automatic (AI voting is out of scope).
- Class mapping: capital = battleship, dreadnought, super_dreadnought, battlecruiser, ironclad_turret_ship, central_battery_ship, monitor, coast_defense_ship; heavy_cruiser; light_cruiser. Other hull types are uncapped and outside the quota.
- Quota per nation = headroom (110 percent) of treaty-class tonnage afloat or building after ratification, with a provisional floor so a navy without capital ships is not frozen out.
- Non-liberal means any government type other than liberal_democracy. Displacement may exceed a class cap by up to 10 percent; calibre never. Such an order is covert, recorded by design id, until a monthly detection roll exposes the nation (+3 tension with every signatory, -2 prestige); an exposed nation loses the allowance.
- Ratification applies the strict cap; the 10 percent allowance applies to orders after signing.
- A conference needs no active war among signatories; tension floor is the highest tension among non-war pairs.
- Dissolution: any war between signatories becoming ACTIVE, or repudiation by a signatory, ends the treaty and raises a rearmament alert event.

## Acceptance criteria

- `armsTreaty` ruleset section: strict Effect schema, PROVISIONAL values with BALANCE_TARGET/LOW provenance, sourced p.65 items separated from unsourced ones.
- Order validation rejects over-cap displacement, over-cap calibre and quota overflow with typed `_tag` rejections; refits are constrained the same way.
- Ratification cancels non-compliant in-build projects with 50 percent salvage of paid work; completed ships are kept.
- Liberal democracies cannot cheat; others can by up to 10 percent displacement and never calibre; detection and scandal behave as above.
- Expiry after 120 months and early dissolution emit events and clear the treaty.
- Saves persist `activeTreaty` with a parity test; replay goldens move only with an understood cause.

## Approach

agent decides.

## Required tests

Schema decode tests; pure compliance, salvage, cheat, detection and expiry tests; phase test through `runDiplomacyPhase`; persistence round trip; compiled-1880 cross-process test that the corpus is unchanged.

## Expected artifacts

Draft PR into `dev`, #398 decision comment listing PROVISIONAL values, ledger row.

## Delivery authority

- Pull request: draft at first push, ready when gates pass.
- Merge: not authorized.
- High-risk: independent review required before ready-to-merge.

## Blockers that need a human

The permanent stop conditions in `AGENTS.md`; an unexplained golden hash move.

## Downstream work

Investigate, implement, test, validate, open the draft PR, supervise CI to a terminal state. UI and AI voting follow as separate tickets.

## Cleanup

`pnpm worktrees status feat-arms-treaties merged` after merge.
