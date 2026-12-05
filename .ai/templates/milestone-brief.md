# Milestone <ID>: <title>

## Objective

One measurable end-to-end outcome.

## Canonical requirements

List requirement IDs and canonical sections.

## Starting state

Describe expected repository capabilities. The agent must verify rather than assume them.

## In scope

- Explicit behavior
- Packages and boundaries
- Required artifacts

## Out of scope

- Deferred systems
- Prohibited shortcuts
- Production claims this milestone does not establish

## Required implementation

Describe public contracts, authoritative transitions, diagnostics, persistence, cancellation, and security behavior.

## Acceptance tests

List exact behavioral, invalid-input, invariant, property, metamorphic, save/load, replay, cross-process, security, and cleanup evidence required.

## Determinism proof

List authoritative hashes and repetitions that must match. Moves are repinned per [replay-corpus.md](../../docs/agents/replay-corpus.md).

## Compatibility and versions

Identify formats, formulas, RNG, commands, events, saves, and migrations affected.

## Performance observations

Name benchmark fixtures and regression metrics. Do not make wall-clock data authoritative.

## Stop conditions

List milestone-specific decision triggers in addition to the permanent agent rules.

## Required delivery

- code and tests;
- traceability;
- validation report;
- changed-file summary;
- Conventional Commits;
- pull-request description when available.
