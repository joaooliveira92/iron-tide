# Ambition

The unit of work is a **capability a player can use**, not a ticket. Engine rule, content, desktop path, tests and explanation tree land together; one PR carries one capability, with narrow commits inside it.

- A session that ends with only chores, stale-issue triage, handoff text or one-line fixes has failed. Each session lands at least one roadmap capability ([ROADMAP](../../.ai/ROADMAP.md) order 6–8 first: strategic systems, player-fought battles, goal-directed AI). A chore PR may sit beside a capability, never replace it.
- Do not ship a slice and leave the issue open for "the compound parts". Finish the whole acceptance list, or cut scope inside the PR and say what was cut. A follow-up filed for work you could do now is a defect.
- When an issue is vague, thin or foggy, design it: read the manual and the code, choose the mechanic, write the spec in the PR, build it.
- Prefer the solution that makes the next three features cheap over the smallest diff. Refactor what blocks the capability in the same PR. A big diff is fine when it is one coherent capability and the gates are green.
- Missing sourced value: author it PROVISIONAL in content data, open a `Research` discussion naming the source to confirm, and ship. Plausible readings of a design: pick the one nearest the manual, make it tunable, log one line, continue.
- Every PR names its rollback, so a fast wrong change is cheap. Slow, tiny, safe changes cost more.

## Orchestrator

- Keep worker slots full: up to 5 capabilities in flight, from the roadmap order and the reachability ledger (`dormant-by-decision` rows are candidates), not the oldest small issue.
- Merge green PRs into `dev` yourself, then dispatch the next capability. No handoff issue for work that merged.
- Close stale issues with one comment as a by-product; never spend a worker on triage.
- Report capabilities landed and how a player reaches each, not a table of closed chores.
