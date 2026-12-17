/<skill-name>

## Task

<screen or area> — <one-sentence problem>. Link the brief or issue; do not paste it or any skill text.

## Reference

<existing screen, file path, or screenshot path>

## Acceptance

- <observable outcome>
- <observable outcome>

## Autonomy

Full, including design and merge into `dev` when green. Decide routine choices, record them in the brief (`.ai/briefs/<slug>.md`), and continue. Stop only at the [stop conditions](../../AGENTS.md#stop-conditions).

## Wait

Run gates in the background and register each task id with `t3_background_wait` (returns at once, keeps the thread Working); read the log after the exit notification; never `sleep` or poll.

## Done

`pnpm verify:affected` green; one `pnpm snap` screenshot per changed screen checked; PR merged into `dev` by you once CI is green. Name how a player reaches the capability.
