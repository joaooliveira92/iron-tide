import { canonicalSerialize, compareCodePoints } from "@bluewave/deterministic";
import { OFFER_RESPONSES } from "@bluewave/messages";
import { Data, Result, Schema, SchemaIssue } from "effect";

export const REPLAY_FORMAT_VERSION = 4;
export const SUPPORTED_REPLAY_FORMAT_VERSIONS = [1, 2, 3, 4] as const;
export const DYNAMIC_HASH_FORMAT_VERSION = 4;

export const REPLAY_SETUP_IDS = [
  "armed-adriatic-war",
  "armed-malta-war",
  "certain-construction-events",
  "raider-interception",
  "unrest-phase",
] as const;
export type ReplaySetupId = (typeof REPLAY_SETUP_IDS)[number];

const Hash = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const LedgerCheckpoint = Schema.Struct({
  count: Count,
  entryHashes: Schema.Array(Hash),
}).check(
  Schema.makeFilter((ledger) =>
    ledger.count === ledger.entryHashes.length
      ? undefined
      : `count ${String(ledger.count)} must equal the number of entry hashes ${String(ledger.entryHashes.length)}`,
  ),
);

const Id = Schema.NonEmptyString;
const Money = Schema.Int;

const SetBudgetAllocationBody = Schema.Struct({
  type: Schema.Literal("SetBudgetAllocation"),
  nationId: Id,
  appropriationRateBp: Money,
  researchBudget: Money,
});

const SetResearchPriorityBody = Schema.Struct({
  type: Schema.Literal("SetResearchPriority"),
  nationId: Id,
  fieldPriorities: Schema.Record(Schema.String, Money),
  exactTechId: Schema.optional(Id),
});

const OrderConstructionBody = Schema.Struct({
  type: Schema.Literal("OrderConstruction"),
  nationId: Id,
  designVersionId: Id,
  quantity: Schema.Int,
});

const SetShipReadinessBody = Schema.Struct({
  type: Schema.Literal("SetShipReadiness"),
  nationId: Id,
  shipIds: Schema.Array(Id),
  readiness: Schema.Literals(["ACTIVE", "RESERVE", "MOTHBALLED"]),
});

const SetSpecialTrainingBody = Schema.Struct({
  type: Schema.Literal("SetSpecialTraining"),
  nationId: Id,
  subjects: Schema.Array(Id),
});

const SetTradeDutyBody = Schema.Struct({
  type: Schema.Literal("SetTradeDuty"),
  nationId: Id,
  shipIds: Schema.Array(Id),
  duty: Schema.Literals(["TRADE_PROTECTION", "RAIDER", "NONE"]),
});

const SelectInvasionTargetBody = Schema.Struct({
  type: Schema.Literal("SelectInvasionTarget"),
  nationId: Id,
  warId: Id,
  areaId: Id,
});

const CancelInvasionTargetBody = Schema.Struct({
  type: Schema.Literal("CancelInvasionTarget"),
  nationId: Id,
  warId: Id,
});

const RepudiateTreatyBody = Schema.Struct({
  type: Schema.Literal("RepudiateTreaty"),
  nationId: Id,
});

const SetSubmarinePolicyBody = Schema.Struct({
  type: Schema.Literal("SetSubmarinePolicy"),
  nationId: Id,
  policy: Schema.Literals(["FLEET_SUPPORT", "PRIZE_RULES", "UNRESTRICTED"]),
});

const HoldFleetExerciseBody = Schema.Struct({
  type: Schema.Literal("HoldFleetExercise"),
  nationId: Id,
  shipIds: Schema.Array(Id),
});

const ChangeDivisionDoctrineBody = Schema.Struct({
  type: Schema.Literal("ChangeDivisionDoctrine"),
  nationId: Id,
  divisionId: Id,
  divisionRole: Schema.optional(Id),
  preferredFormation: Schema.optional(Id),
});

const AssignForeignStationBody = Schema.Struct({
  type: Schema.Literal("AssignForeignStation"),
  nationId: Id,
  shipIds: Schema.Array(Id),
});

const ClearForeignStationBody = Schema.Struct({
  type: Schema.Literal("ClearForeignStation"),
  nationId: Id,
  shipIds: Schema.Array(Id),
});

const DeclareWarBody = Schema.Struct({
  type: Schema.Literal("DeclareWar"),
  nationId: Id,
  targetNationId: Id,
});

const ProposePeaceBody = Schema.Struct({
  type: Schema.Literal("ProposePeace"),
  nationId: Id,
  warId: Id,
  term: Schema.Union([
    Schema.Struct({ _tag: Schema.Literal("StatusQuo") }),
    Schema.Struct({ _tag: Schema.Literal("CedeArea"), areaId: Id }),
  ]),
});

const AcceptPeaceBody = Schema.Struct({
  type: Schema.Literal("AcceptPeace"),
  nationId: Id,
  warId: Id,
});

const MoveFleetBody = Schema.Struct({
  type: Schema.Literal("MoveFleet"),
  nationId: Id,
  fleetId: Id,
  toAreaId: Id,
  shipIds: Schema.optional(Schema.Array(Id)),
});

export const ReplayCommandBodySchema = Schema.Union([
  SetBudgetAllocationBody,
  SetResearchPriorityBody,
  OrderConstructionBody,
  SetShipReadinessBody,
  SetSpecialTrainingBody,
  SetTradeDutyBody,
  SetSubmarinePolicyBody,
  SelectInvasionTargetBody,
  CancelInvasionTargetBody,
  RepudiateTreatyBody,
  HoldFleetExerciseBody,
  ChangeDivisionDoctrineBody,
  AssignForeignStationBody,
  ClearForeignStationBody,
  DeclareWarBody,
  ProposePeaceBody,
  AcceptPeaceBody,
  MoveFleetBody,
]);

export const ReplayCommandEnvelopeSchema = Schema.Struct({
  commandId: Id,
  version: Id,
  expectedSnapshotHash: Hash,
  idempotencyKey: Id,
  timestamp: Schema.String,
  body: ReplayCommandBodySchema,
});

export type ReplayCommandEnvelope = typeof ReplayCommandEnvelopeSchema.Type;

export const ReplayOfferAnswerSchema = Schema.Struct({
  ordinal: Count,
  interruptionId: Id,
  battleId: Id,
  response: Schema.Literals(OFFER_RESPONSES),
});

export type ReplayOfferAnswer = typeof ReplayOfferAnswerSchema.Type;

const MonthCheckpoint = Schema.Struct({
  turnNumber: Count,
  commands: Schema.Array(ReplayCommandEnvelopeSchema),
  offerAnswers: Schema.optionalKey(Schema.Array(ReplayOfferAnswerSchema)),
  snapshotHash: Hash,
  commandLedgerDigest: Schema.optionalKey(Hash),
  replayVerificationHash: Schema.optionalKey(Hash),
  ledgers: Schema.Struct({
    command: LedgerCheckpoint,
    event: LedgerCheckpoint,
    financial: LedgerCheckpoint,
    random: LedgerCheckpoint,
  }),
});

export const ReplayFileSchema = Schema.Struct({
  formatVersion: Schema.Literals(SUPPORTED_REPLAY_FORMAT_VERSIONS),
  scenarioId: Schema.String,
  rulesetVersion: Schema.String,
  compatibilityVersion: Schema.String,
  seed: Schema.String,
  contentHash: Schema.optionalKey(Hash),
  initial: Schema.Struct({
    kind: Schema.Literal("production-pack"),
    pack: Schema.String,
    snapshotHash: Hash,
    setup: Schema.optionalKey(Schema.Literals(REPLAY_SETUP_IDS)),
  }),
  engineOptions: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("default") }),
    Schema.Struct({
      kind: Schema.Literal("player"),
      playerNationId: Schema.String,
      battleOffers: Schema.optionalKey(Schema.Literal(true)),
    }),
  ]),
  months: Schema.Array(MonthCheckpoint),
});

export type ReplayFile = typeof ReplayFileSchema.Type;
export type LedgerName = keyof ReplayFile["months"][number]["ledgers"];

export class ReplayFileError extends Data.TaggedError("ReplayFileError")<{
  readonly message: string;
}> {}

const parseOptions = { onExcessProperty: "error", errors: "all" } as const;
const formatter = SchemaIssue.makeFormatterStandardSchemaV1();
const decodeFile = Schema.decodeUnknownResult(ReplayFileSchema, parseOptions);

export function legacyStampError(file: ReplayFile): ReplayFileError | undefined {
  const stamped = file.months.some(
    (m) =>
      m.commands.length > 0 ||
      m.commandLedgerDigest !== undefined ||
      m.replayVerificationHash !== undefined,
  );
  return file.formatVersion < DYNAMIC_HASH_FORMAT_VERSION && stamped
    ? new ReplayFileError({
        message: `Replay format version ${String(file.formatVersion)} stamps commands and verifier digests with the full snapshot hash, which the concurrency token replaced; re-record as format version ${String(DYNAMIC_HASH_FORMAT_VERSION)}`,
      })
    : undefined;
}

export function decodeReplayFile(text: string): Result.Result<ReplayFile, ReplayFileError> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Result.fail(new ReplayFileError({ message: "Replay file is not valid JSON" }));
  }
  if (typeof raw === "object" && raw !== null && "formatVersion" in raw) {
    const version = raw.formatVersion;
    if (!(SUPPORTED_REPLAY_FORMAT_VERSIONS as readonly unknown[]).includes(version)) {
      return Result.fail(
        new ReplayFileError({
          message: `Unsupported replay format version ${JSON.stringify(version)}; this build reads versions ${SUPPORTED_REPLAY_FORMAT_VERSIONS.join(", ")}`,
        }),
      );
    }
  }
  const decoded = decodeFile(raw);
  if (Result.isFailure(decoded)) {
    const issues = formatter(decoded.failure.issue).issues.map((issue) => {
      const path = (issue.path ?? []).map(String).join(".");
      return `${path === "" ? "(root)" : path}: ${issue.message}`;
    });
    return Result.fail(
      new ReplayFileError({ message: `Replay file failed validation: ${issues.join("; ")}` }),
    );
  }
  if (
    decoded.success.formatVersion === 1 &&
    decoded.success.months.some((m) => m.commands.length > 0)
  ) {
    return Result.fail(
      new ReplayFileError({
        message:
          "Replay file failed validation: months.commands: format version 1 records no commands",
      }),
    );
  }
  if (decoded.success.formatVersion >= 3 && decoded.success.contentHash !== undefined) {
    return Result.fail(
      new ReplayFileError({
        message: `Replay file failed validation: contentHash: format version ${String(decoded.success.formatVersion)} records no content hash`,
      }),
    );
  }
  const { engineOptions } = decoded.success;
  const offersEnabled = engineOptions.kind === "player" && engineOptions.battleOffers === true;
  if (!offersEnabled && decoded.success.months.some((m) => m.offerAnswers !== undefined)) {
    return Result.fail(
      new ReplayFileError({
        message:
          "Replay file failed validation: months.offerAnswers: recorded without engineOptions.battleOffers",
      }),
    );
  }
  if (
    offersEnabled &&
    decoded.success.months.some(
      (m) => m.commandLedgerDigest !== undefined || m.replayVerificationHash !== undefined,
    )
  ) {
    return Result.fail(
      new ReplayFileError({
        message:
          "Replay file failed validation: months.commandLedgerDigest: engine digests cannot be pinned with engineOptions.battleOffers: the verifier replays a month without an interruption channel",
      }),
    );
  }
  return Result.succeed(decoded.success);
}

export function serializeReplayFile(file: ReplayFile): string {
  const { months, ...head } = file;
  const record: Record<string, unknown> = { ...head, months };
  const lines = Object.keys(record)
    .sort(compareCodePoints)
    .map((key) =>
      key === "months"
        ? `${canonicalSerialize(key)}:[\n${months.map((m) => canonicalSerialize(m)).join(",\n")}\n]`
        : `${canonicalSerialize(key)}:${canonicalSerialize(record[key])}`,
    );
  return `{\n${lines.join(",\n")}\n}\n`;
}
