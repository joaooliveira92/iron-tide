# Context efficiency

Sessions are limited by the 5-hour usage window; every call re-reads the whole prefix.
## Limits

Thresholds live in `scripts/data/agent-context-policy.json`; hooks, tests and the gate read it.

## Controls

| Control | Enforces | Where |
| --- | --- | --- |
| Bash guard | blocks `cat` over the line limit and source writes via Bash; two blocks lock mutations until `agent:map`/`rg` | `scripts/hooks/pre-tool-use-*.mjs` |
| Routing | denies `general-purpose` subagents and full reads of replays, reports, lockfile | `scripts/hooks/pre-tool-use-routing.mjs` |
| Context hook | advises at 100k, warns at 150k, blocks a resume or post-idle prompt above 200k | `scripts/hooks/user-prompt-context.mjs` |
| Stop gate | blocks a stop with dirty tree or unpushed commits | `scripts/hooks/stop-gate.mjs` |
| Resume hook | on compact or resume, prints branch, status, brief, handoff | `scripts/hooks/session-start-resume.mjs` |
| Snap defaults | 1280x800 window, CSS-pixel screenshots, `--full-res` opt-out | `pnpm snap` |
| Screen map | owners, tests and e2e per screen, from `git ls-files` | `pnpm agent:map --screen` |
| Quiet gates | one line on pass, the failing tail and log path on failure | `pnpm preflight:quiet`, `pnpm check:quiet` |
| Gate | policy, hooks, templates, agents and docs stay coherent | `pnpm check:agent-context` |
| Hook timeouts | every command hook sets `timeout` (10-120 s) | `pnpm check:agent-context` |

Override a Bash block with `# agent-guard: allow <reason>` (logged to `~/.claude/tools/ctx-audit/guard-overrides.log`). Override a context block with `ctx-override: <reason>` in the prompt.

## Housekeeping

`pnpm worktrees merge <slug>` only checks: clean worktree, no tracked changes on `dev`, no overwritten untracked files, no conflicts. `--execute` performs the `--no-ff` merge. Then run `pnpm worktrees prune --check`; plain `prune` deletes.

## Session protocol

1. Start: read the handoff or brief, then `git status --short | head`, `pnpm agent:map`. Do not list the repo.
2. During: ranged reads, capped output, `Edit` for changes, subagents for sweeps over five files, `pnpm verify:affected` while iterating, one full gate on the final commit.
3. State: keep a state block of at most 12 lines (goal, branch, done, next, decisions, files, validation owed); rewrite it at milestones.
4. Hand off at the 150k warning, a usage-limit warning, or a finished slice: commit, fill the [handoff template](../../.ai/templates/handoff.md), put durable decisions in the brief or an issue, run `node scripts/verify-agent-context.mjs --handoff <file>`.
5. Resume from the handoff in a fresh session, never above the block limit.
6. Stop only for a stop condition in [AGENTS.md](../../AGENTS.md). Call the advisor before 100k, not after.

## Measuring

`python3 ~/.claude/tools/ctx-audit/ctx_audit.py --hours 40` reports KPIs from transcripts. The `alwaysOnMaxBytes` ratchet caps always-on context; `node scripts/verify-agent-context.mjs --rank` lists its sources largest first.
