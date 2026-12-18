# Task brief: W-1 trade war, the real model behind the slice-1 stand-in

```yaml
task:
  id: "#1014"
  objective: "A player at war sees trade requirement, protection, shortfall and sinkings on the fleet screen, sets the submarine policy beside them, and the monthly pipeline applies counter-attacks, unrestricted unrest, policy-gated Q-ships and AI shortfalls"
  repository: "joaooliveira92/iron-tide"
  target_branch: "dev"
  working_branch: "feat/issue-1014-trade-war"
  worktree: ".worktrees/feat-trade-war"
  risk: "high"
  pull_request: null
  pr_authorized: true
  merge_authorized: true
  validation:
    - "pnpm verify:affected"
    - "pnpm preflight"
    - "pnpm test:scripts"
    - "pnpm check"
```

## Problem

Manual pp.36, 70-73. Slices on dev already carry the submarine quota term, ASW escort and Q-ship modifiers, the unrestricted chance multiplier, the blockade reduction, shortfall prestige and the AI duty planner. The gaps below remain.

## Gap table (verified on dev 9283ad82)

| Item                                     | State               | Work                                                                              |
| ---------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| Quota submarine term                     | done                | none                                                                              |
| ASW escorts modify merchant attacks      | done                | none                                                                              |
| Blockade reduces submarine effect        | done                | none                                                                              |
| Shortfall prestige                       | done                | values stay PROVISIONAL; the 1880-05 sacking question on #1014 stays a human call |
| Random patrol ASW counter-attack (p.73)  | missing             | new `counterAttack` rule block, draws, sunk boats leave the attacker              |
| Unrestricted raises enemy unrest (p.36)  | missing             | `unrestPerHit` on the unrestricted block, TRADE_LOSS contribution                 |
| Q-ship only when a policy is set (#1113) | partial             | per-attacker gate on `submarinePolicy` being set                                  |
| Shortfall pressure stand-in draw         | still in code       | removed with its rule fields                                                      |
| AI nations assessed as compliant         | still special-cased | AI nations at war get quota, shortfall and prestige                               |
| Fleet-screen trade panel                 | partial             | sinkings, policy toggle, counter-attack explanation                               |
| #1169 warship-attack formula             | needs-decision      | keep the formula (matches p.72), PROVISIONAL, comment on the issue                |

## Cut scope (stated in the PR)

- The shortfall pressure draw stays only as the fallback for rulesets that author no `submarineThreat` block: its `pressureHit` field is on the frozen event wire and production never reaches it.
- The submarine policy toggle stays on the Diplomacy screen (command channel and draft flow already exist); the fleet trade panel shows the policy in force and where to change it.
- Counter-attack picks among all active trade protection ships of the victim nation, not per sea area (PROVISIONAL, as in #1169).

## Constraints

All new numbers are PROVISIONAL. Golden and content pins move for understood causes only (new rule fields, AI assessment, stand-in removal), re-pinned per docs/agents/replay-corpus.md.

## Acceptance

Deterministic tests drive a compiled 1880 month with an injected submarine and assert authoritative state. Ledger rows `trade-duty` and `submarine-policy` updated and docs/reachability-report.md regenerated.

## Rollback

Revert the PR merge commit; no data migration, saves written under the new rules carry the optional fields only.
