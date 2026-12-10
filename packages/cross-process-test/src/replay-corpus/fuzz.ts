import { monthlyRevenue, researchCap } from "@bluewave/campaign";
import { snapshotConcurrencyToken, unifiedSnapshotHash } from "@bluewave/campaign";
import type { CampaignSlot, CampaignSnapshot } from "@bluewave/campaign";
import {
  APPROPRIATION_RATE_MAX_BP,
  APPROPRIATION_RATE_MIN_BP,
  RESEARCH_BUDGET_MAX,
  RESEARCH_BUDGET_MIN,
} from "@bluewave/campaign";
import { buildConstructionDesignCatalog } from "@bluewave/campaign-engine";
import {
  CommandIdempotencyMap,
  CommandLifecycle,
  type CommandBody,
  type CommandEnvelope,
} from "@bluewave/commands";
import {
  CANONICAL_RESEARCH_FIELD_IDS,
  RESEARCH_FIELD_PRIORITY_WEIGHTS,
} from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, hashWithContext } from "@bluewave/deterministic";
import { RandomEngine, splitSeed, type RandomStream } from "@bluewave/random";
import { Data, Result, Schema } from "effect";

import { firstLedgerDifference } from "./checkpoint.js";
import {
  advance,
  formatDivergence,
  productionStartSnapshot,
  saveAndLoad,
  type ExecutorPerturbation,
  type ReplayDivergence,
  type RoundTripOptions,
} from "./corpus.js";
import { LEDGER_ORDER, monthCheckpoint } from "./checkpoint.js";
import { SUBSYSTEMS, monthCoverage } from "./coverage.js";
import { monthInvariantViolations, type InvariantViolation } from "./invariants.js";
import type { ReplayFile } from "./format.js";

type MonthCheckpoint = ReplayFile["months"][number];

export interface FuzzCase {
  readonly seed: string;
  readonly months: number;
}

export const FUZZ_CASES: readonly FuzzCase[] = [
  { seed: "fuzz-1880-a", months: 4 },
  { seed: "fuzz-1880-b", months: 4 },
  { seed: "fuzz-1880-c", months: 4 },
  { seed: "fuzz-1880-d", months: 4 },
  { seed: "fuzz-1880-e", months: 4 },
  { seed: "fuzz-1880-f", months: 4 },
];

const ROOT_CONTEXT = "bluewave/replay-fuzz/v1";
const MONTH_DIGEST_CONTEXT = "bluewave/replay-fuzz/month/v1";
const CASE_DIGEST_CONTEXT = "bluewave/replay-fuzz/case/v1";
const MAX_COMMANDS_PER_MONTH = 3;
export const COMMAND_KINDS = [
  "SetBudgetAllocation",
  "SetResearchPriority",
  "OrderConstruction",
] as const;

function pick(stream: RandomStream, lo: number, hi: number): number {
  return lo + Math.min(hi - lo, Math.floor(stream.next() * (hi - lo + 1)));
}

export type CommandKind = (typeof COMMAND_KINDS)[number];

type Draw = (lo: number, hi: number) => number;

function candidate(
  kind: CommandKind,
  snapshot: CampaignSnapshot,
  slot: CampaignSlot,
  draw: Draw,
): CommandBody | undefined {
  if (kind === "SetBudgetAllocation") {
    const nation = snapshot.nations.get(slot.nationId);
    if (nation === undefined) return undefined;
    const rate = draw(APPROPRIATION_RATE_MIN_BP, APPROPRIATION_RATE_MAX_BP);
    const cap = Number(researchCap(monthlyRevenue(nation.baseResources, SafeInt(rate))));
    return {
      type: "SetBudgetAllocation",
      nationId: slot.nationId,
      appropriationRateBp: SafeInt(rate),
      researchBudget: SafeInt(draw(RESEARCH_BUDGET_MIN, Math.min(RESEARCH_BUDGET_MAX, cap))),
    };
  }
  if (kind === "SetResearchPriority") {
    const weights = Object.values(RESEARCH_FIELD_PRIORITY_WEIGHTS);
    const fieldPriorities: Record<string, SafeInt> = {};
    for (const field of CANONICAL_RESEARCH_FIELD_IDS) {
      fieldPriorities[field] = SafeInt(weights[draw(0, weights.length - 1)] ?? 1);
    }
    return { type: "SetResearchPriority", nationId: slot.nationId, fieldPriorities };
  }
  const month = Number(snapshot.turnNumber);
  const year = snapshot.startYear + Math.floor((snapshot.startMonth - 1 + month) / 12);
  const buildable = buildConstructionDesignCatalog(snapshot, slot.nationId, year).filter(
    (entry) => entry.available,
  );
  const design = buildable[draw(0, Math.max(0, buildable.length - 1))];
  if (design === undefined) return undefined;
  return {
    type: "OrderConstruction",
    nationId: slot.nationId,
    designVersionId: design.designId,
    quantity: draw(1, 2),
  };
}

function acceptedEnvelopes(
  bodies: readonly (CommandBody | undefined)[],
  turn: string,
  snapshot: CampaignSnapshot,
  slot: CampaignSlot,
): CommandEnvelope<CommandBody>[] {
  const snapshotHash = snapshotConcurrencyToken(snapshot);
  const lifecycle = new CommandLifecycle();
  const commands: CommandEnvelope<CommandBody>[] = [];
  for (const [index, body] of bodies.entries()) {
    if (body === undefined) continue;
    const commandId = `fuzz-${turn}-${String(index)}`;
    const envelope: CommandEnvelope<CommandBody> = {
      commandId,
      version: "0.1.0",
      expectedSnapshotHash: snapshotHash,
      idempotencyKey: `ik-${commandId}`,
      timestamp: "replay-fuzz",
      body,
    };
    const outcome = lifecycle.process(envelope, snapshot, slot, new CommandIdempotencyMap());
    if (outcome.type === "success") commands.push(envelope);
  }
  return commands;
}

export function generateFuzzCommands(
  seed: string,
  snapshot: CampaignSnapshot,
): { issued: number; commands: CommandEnvelope<CommandBody>[] } {
  const slot = snapshot.slots[0];
  if (slot === undefined) return { issued: 0, commands: [] };
  const turn = String(snapshot.turnNumber);
  const engine = new RandomEngine(splitSeed(splitSeed(seed, ROOT_CONTEXT), `month:${turn}`));
  const shape = engine.stream("shape");
  const count = pick(shape, 0, MAX_COMMANDS_PER_MONTH);
  const bodies: (CommandBody | undefined)[] = [];
  for (let index = 0; index < count; index++) {
    const kind = COMMAND_KINDS[pick(shape, 0, COMMAND_KINDS.length - 1)] as CommandKind;
    const stream = engine.stream(`command:${String(index)}:${kind}`);
    bodies.push(candidate(kind, snapshot, slot, (lo, hi) => pick(stream, lo, hi)));
  }
  const commands = acceptedEnvelopes(bodies, turn, snapshot, slot);
  return { issued: commands.length, commands };
}

export const PICK_SCALE = 1000;

export interface CommandPick {
  readonly kind: CommandKind;
  readonly draws: readonly number[];
}

export type CommandPlan = readonly (readonly CommandPick[])[];

export function planCommands(
  picks: readonly CommandPick[],
  snapshot: CampaignSnapshot,
): { issued: number; commands: CommandEnvelope<CommandBody>[] } {
  const slot = snapshot.slots[0];
  if (slot === undefined) return { issued: 0, commands: [] };
  const bodies = picks.map((entry) => {
    let cursor = 0;
    const draw: Draw = (lo, hi) => {
      const fraction = entry.draws[cursor++ % Math.max(1, entry.draws.length)] ?? 0;
      return lo + Math.min(hi - lo, Math.floor((fraction / PICK_SCALE) * (hi - lo + 1)));
    };
    return candidate(entry.kind, snapshot, slot, draw);
  });
  const commands = acceptedEnvelopes(bodies, String(snapshot.turnNumber), snapshot, slot);
  return { issued: commands.length, commands };
}

export interface FuzzRun {
  readonly months: readonly MonthCheckpoint[];
  readonly monthDigests: readonly string[];
  readonly digest: string;
  readonly commandsIssued: number;
  readonly commandsAccepted: number;
  readonly subsystems: readonly string[];
  readonly invariantViolations: readonly InvariantViolation[];
  readonly roundTripDivergence?: ReplayDivergence;
}

export interface FuzzRunOptions {
  readonly perturb?: ExecutorPerturbation;
  readonly roundTrip?: RoundTripOptions;
}

export function runFuzzCase(fuzzCase: FuzzCase, options: FuzzRunOptions = {}): FuzzRun {
  return runMonths(
    fuzzCase.seed,
    fuzzCase.months,
    (snapshot) => generateFuzzCommands(fuzzCase.seed, snapshot),
    options,
  );
}

export function runCommandPlan(
  seed: string,
  plan: CommandPlan,
  options: FuzzRunOptions = {},
): FuzzRun {
  return runMonths(
    seed,
    plan.length,
    (snapshot, month) => planCommands(plan[month - 1] ?? [], snapshot),
    options,
  );
}

function runMonths(
  seed: string,
  monthCount: number,
  commandsFor: (
    snapshot: CampaignSnapshot,
    month: number,
  ) => {
    issued: number;
    commands: CommandEnvelope<CommandBody>[];
  },
  options: FuzzRunOptions,
): FuzzRun {
  let snapshot = productionStartSnapshot();
  const months: MonthCheckpoint[] = [];
  const seen = new Set<string>();
  const violations: InvariantViolation[] = [];
  let issued = 0;
  let accepted = 0;
  for (let month = 1; month <= monthCount; month++) {
    const generated = commandsFor(snapshot, month);
    issued += generated.issued;
    const perturb = options.perturb?.month === month ? options.perturb : undefined;
    const step = advance(snapshot, seed, {
      ...perturb,
      commands: () => generated.commands,
    });
    months.push(monthCheckpoint(Number(snapshot.turnNumber), step.result));
    accepted += step.result.commandLedger.all.filter((o) => o.type === "success").length;
    violations.push(...monthInvariantViolations(step.result));
    for (const id of monthCoverage(step.result).subsystems) seen.add(id);
    snapshot = step.next;
    if (options.roundTrip !== undefined && month < monthCount) {
      const expected = unifiedSnapshotHash(snapshot);
      const stored = options.roundTrip.lossy?.(snapshot, month) ?? snapshot;
      const trip = saveAndLoad(stored);
      const actual = trip.ok ? unifiedSnapshotHash(trip.snapshot) : `(load failed: ${trip.reason})`;
      if (actual !== expected) {
        return finish(months, issued, accepted, seen, violations, {
          month,
          turnNumber: Number(snapshot.turnNumber),
          where: "roundtrip",
          expected,
          actual,
        });
      }
      if (trip.ok) snapshot = trip.snapshot;
    }
  }
  return finish(months, issued, accepted, seen, violations);
}

function finish(
  months: readonly MonthCheckpoint[],
  issued: number,
  accepted: number,
  seen: ReadonlySet<string>,
  invariantViolations: readonly InvariantViolation[],
  roundTripDivergence?: ReplayDivergence,
): FuzzRun {
  const monthDigests = months.map((m) =>
    hashWithContext(canonicalSerialize(m), MONTH_DIGEST_CONTEXT),
  );
  return {
    months,
    monthDigests,
    digest: hashWithContext(canonicalSerialize(monthDigests), CASE_DIGEST_CONTEXT),
    commandsIssued: issued,
    commandsAccepted: accepted,
    subsystems: SUBSYSTEMS.map((s) => s.id).filter((id) => seen.has(id)),
    invariantViolations,
    ...(roundTripDivergence === undefined ? {} : { roundTripDivergence }),
  };
}

export function fuzzSubsystems(cases: readonly FuzzCase[] = FUZZ_CASES): readonly string[] {
  const seen = new Set(cases.flatMap((c) => runFuzzCase(c).subsystems));
  return SUBSYSTEMS.map((s) => s.id).filter((id) => seen.has(id));
}

export type FuzzProperty = "repeatability" | "roundtrip" | "pinned";

export type FuzzOutcome =
  | { readonly ok: true; readonly digest: string }
  | {
      readonly ok: false;
      readonly property: FuzzProperty;
      readonly seed: string;
      readonly months: number;
      readonly divergence: ReplayDivergence;
    };

export interface PinnedCase extends FuzzCase {
  readonly digest: string;
  readonly monthDigests: readonly string[];
}

export interface CheckOptions {
  readonly secondRun?: ExecutorPerturbation;
  readonly roundTrip?: RoundTripOptions;
  readonly pinned?: PinnedCase;
}

function firstDifference(
  expected: readonly MonthCheckpoint[],
  actual: readonly MonthCheckpoint[],
): ReplayDivergence | undefined {
  for (const [index, a] of actual.entries()) {
    const e = expected[index];
    if (e === undefined) continue;
    for (const ledger of LEDGER_ORDER) {
      const d = firstLedgerDifference(e.ledgers[ledger].entryHashes, a.ledgers[ledger].entryHashes);
      if (d !== undefined) {
        return {
          month: index + 1,
          turnNumber: a.turnNumber,
          where: ledger,
          ...d,
          expectedCount: e.ledgers[ledger].count,
          actualCount: a.ledgers[ledger].count,
        };
      }
    }
    if (e.snapshotHash !== a.snapshotHash) {
      return {
        month: index + 1,
        turnNumber: a.turnNumber,
        where: "snapshot",
        expected: e.snapshotHash,
        actual: a.snapshotHash,
      };
    }
  }
  return undefined;
}

export function commandPlanDivergence(
  seed: string,
  plan: CommandPlan,
  options: CheckOptions = {},
): { readonly property: FuzzProperty; readonly divergence: ReplayDivergence } | undefined {
  const first = runCommandPlan(seed, plan);
  const second = runCommandPlan(
    seed,
    plan,
    options.secondRun === undefined ? {} : { perturb: options.secondRun },
  );
  const repeat = firstDifference(first.months, second.months);
  if (repeat !== undefined) return { property: "repeatability", divergence: repeat };

  const tripped = runCommandPlan(seed, plan, { roundTrip: options.roundTrip ?? {} });
  if (tripped.roundTripDivergence !== undefined) {
    return { property: "roundtrip", divergence: tripped.roundTripDivergence };
  }
  const trip = firstDifference(first.months, tripped.months);
  if (trip !== undefined) return { property: "roundtrip", divergence: trip };
  return undefined;
}

export function formatCommandPlanFailure(
  seed: string,
  plan: CommandPlan,
  report: { readonly property: FuzzProperty; readonly divergence: ReplayDivergence },
): string {
  const { divergence } = report;
  const commands = plan[divergence.month - 1] ?? [];
  const pick = commands[divergence.entryIndex ?? 0];
  const command =
    pick === undefined
      ? "no command"
      : `${pick.kind} (command ${String((divergence.entryIndex ?? 0) + 1)})`;
  return [
    `property ${report.property} failed: seed ${seed}`,
    `  first difference at month ${String(divergence.month)}, command ${command}`,
    formatDivergence(divergence).trimEnd(),
    `  reproduce: pnpm replay:fuzz plan ${seed} '${JSON.stringify(plan)}'`,
    "",
  ].join("\n");
}

export function checkFuzzCase(fuzzCase: FuzzCase, options: CheckOptions = {}): FuzzOutcome {
  const fail = (property: FuzzProperty, divergence: ReplayDivergence): FuzzOutcome => ({
    ok: false,
    property,
    seed: fuzzCase.seed,
    months: fuzzCase.months,
    divergence,
  });
  const first = runFuzzCase(fuzzCase);
  const second = runFuzzCase(
    fuzzCase,
    options.secondRun === undefined ? {} : { perturb: options.secondRun },
  );
  const repeat = firstDifference(first.months, second.months);
  if (repeat !== undefined) return fail("repeatability", repeat);

  const tripped = runFuzzCase(fuzzCase, { roundTrip: options.roundTrip ?? {} });
  if (tripped.roundTripDivergence !== undefined) {
    return fail("roundtrip", tripped.roundTripDivergence);
  }
  const trip = firstDifference(first.months, tripped.months);
  if (trip !== undefined) return fail("roundtrip", trip);

  const pinned = options.pinned;
  if (pinned !== undefined) {
    const length = Math.max(pinned.monthDigests.length, first.monthDigests.length);
    let index = -1;
    for (let i = 0; i < length && index < 0; i++) {
      if (pinned.monthDigests[i] !== first.monthDigests[i]) index = i;
    }
    if (index >= 0 || pinned.digest !== first.digest) {
      const month = index < 0 ? 1 : index + 1;
      return fail("pinned", {
        month,
        turnNumber: first.months[month - 1]?.turnNumber ?? 0,
        where: "snapshot",
        expected: pinned.monthDigests[month - 1] ?? pinned.digest,
        actual: first.monthDigests[month - 1] ?? first.digest,
      });
    }
  }
  return { ok: true, digest: first.digest };
}

export function formatFuzzFailure(outcome: Extract<FuzzOutcome, { readonly ok: false }>): string {
  const d = outcome.divergence;
  const entry = d.entryIndex === undefined ? "" : ` entry ${String(d.entryIndex)}`;
  return [
    `fuzz ${outcome.property} failed: seed ${outcome.seed}, ${String(outcome.months)} months`,
    `  first difference at month ${String(d.month)} ${d.where}${entry}`,
    `  expected ${d.expected}`,
    `  actual   ${d.actual}`,
    `  reproduce: pnpm replay:fuzz run ${outcome.seed} ${String(outcome.months)}`,
    "",
  ].join("\n");
}

const Hash = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const FuzzManifestSchema = Schema.Struct({
  formatVersion: Schema.Literal(1),
  cases: Schema.Array(
    Schema.Struct({
      seed: Schema.String,
      months: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
      digest: Hash,
      monthDigests: Schema.Array(Hash),
    }),
  ),
});
export type FuzzManifest = typeof FuzzManifestSchema.Type;

export class FuzzManifestError extends Data.TaggedError("FuzzManifestError")<{
  readonly message: string;
}> {}

const decodeManifest = Schema.decodeUnknownResult(FuzzManifestSchema, {
  onExcessProperty: "error",
  errors: "all",
});

export function decodeFuzzManifest(text: string): FuzzManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FuzzManifestError({ message: "Fuzz manifest is not valid JSON" });
  }
  const decoded = decodeManifest(raw);
  if (Result.isFailure(decoded)) {
    throw new FuzzManifestError({ message: "Fuzz manifest failed validation" });
  }
  return decoded.success;
}

export function recordFuzzManifest(cases: readonly FuzzCase[]): string {
  const manifest: FuzzManifest = {
    formatVersion: 1,
    cases: cases.map((c) => {
      const run = runFuzzCase(c);
      return { seed: c.seed, months: c.months, digest: run.digest, monthDigests: run.monthDigests };
    }),
  };
  return `${canonicalSerialize(manifest)}\n`;
}
