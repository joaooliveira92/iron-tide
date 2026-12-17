# Session kickoff

Paste this as the first message of a fresh orchestrator session.

```
Read AGENTS.md (especially Ambition), .ai/ROADMAP.md and .ai/ORCHESTRATION.md. Then run as orchestrator.

Goal this session: land 3 to 5 player-reachable capabilities on `dev`, in parallel.

1. Survey: `pnpm worktrees status`, `docs/reachability-report.md` and the "Gap against the manual" table in .ai/SPRINT-PLAN.md. Pick the capabilities with the most player value that the engine already half-supports. Prefer ROADMAP order 6-8: strategic systems (prestige, events, treaties, readiness, trade war, invasions), player-fought battles, goal-directed AI. Skip chores, stale issues and anything already shipped.
2. For each, write a T2 brief (merge authorized into dev) covering engine, content, desktop path, tests and explanation tree. If the issue is thin, design the mechanic yourself from the manual and put the spec in the brief.
3. Fan out one strongest-fit worker per capability in its own worktree (max 5). Keep your own thread for integration, review of diffs, and merges.
4. When a worker's PR is green on CI, merge it into dev yourself, then dispatch the next capability into the free slot. Missing sourced numbers are PROVISIONAL plus a Research discussion; never a blocker. A blocked capability gets a decision request and you move to the next one.
5. Do not end the session with a table of chores. Report the capabilities that landed, how a player reaches each, which gates ran, and rollback per PR.

At 150k context: commit, run the handoff skill, and report. The handoff lists only what is unmerged and the next capabilities to take; do not open a tracker issue for it.
```
