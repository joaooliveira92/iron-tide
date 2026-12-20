# Task brief: invasions end to end and pre-1925 surprise attack

```yaml
task:
  id: "#1003, #1004"
  objective: "A selected invasion target can launch monthly, fight an escort battle and transfer the possession; wars can open with an era-specific surprise attack."
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-1003-invasions"
  worktree: ".worktrees/feat-invasions"
  risk: "high"
  pr_authorized: true
  merge_authorized: true
  validation:
    - "pnpm verify:affected"
    - "pnpm preflight"
    - "pnpm test:scripts"
    - "pnpm check"
```

## Problem

Invasion target selection and range (merged) never lead anywhere: no launch, no battle, no transfer. Wars never open with a surprise strike. Rules R4-R7 in the issue bodies.

## Constraints and non-goals

- Deterministic: draws go through `createRaiderDraw` with domain-separated streams `invasion-launch` and `surprise-attack`; integer basis points only.
- No compatibility-version bump: `invasionResults` is an optional war-state record absent from existing hashes (precedent #1202).
- No nation is assigned the `surprise_attack` or `global_naval_power` trait (would fabricate canonical content); #1004 stays dormant in production content.
- Not wired: post-1925 submarine sneak and carrier strike, blitzkrieg (no fascist or communist nation in the 1880 pack).

## Decisions

- #1206 home-area possession: option 1, not invadable, tunable as `invasion.homeAreaProtected`.
- Naval strength is the weighted firepower of invader and defender ships within invasion range of the target.
- An undefended target is taken by an unopposed landing; a failed escort battle keeps the target.
- INVASION and surprise battles are operationally unavoidable (no decline) and ride the existing generation and offer flow through a scripted-engagement seam.
- Cession of a possession in peace and invasion transfer share `transferArea`; invasion repositions foreign fleets to their home area (DR-0054 Q4).

## PROVISIONAL numbers (ruleset `invasion.launch`, `invasion.surprise`)

Launch: base 500 bp, margin slope 6000, amphibious 300 per tech, cap 9000, hull weights by type. Surprise: base 8000 bp, repeat-war discount 2500, era end 1925, surprised crew 6000 bp, strike hulls destroyer, torpedo boat, torpedo cruiser. No sourced curve exists; all tunable in data.

## Acceptance criteria

- Launch, landing, repulse, unopposed, no-superiority, failed roll and surprise cases pass in compiled-month tests (`packages/phase-engine/test/invasion-launch.test.ts`, `surprise-attack.test.ts`).
- Player path: Diplomacy overview invasion panel, map legend lines, monthly report invasions section with launch-odds explanation tree.
- Ledger rows `invasion-target`, `invasion-range`, `invasion-launch-landing` reachable; `invasion-surprise-attack` dormant-by-decision on #1004.

## Rollback

Revert the PR merge commit; persisted `invasionResults` is optional and ignored by older readers only after revert of the schema, so saves made on this branch should not be carried back.
