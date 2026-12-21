import type {
  BudgetProjectCommand,
  CommandEnvelope,
  DeclareBlockadeCommand,
  DeclareWarCommand,
  MoveFleetCommand,
  SetResearchPriorityCommand,
  SetSubmarinePolicyCommand,
  SetTradeDutyCommand,
  SubmitDesignCommand,
} from "@bluewave/commands";
import { SafeInt } from "@bluewave/contracts";
import { sha256Hex } from "@bluewave/deterministic";
import { AiError } from "./errors.js";

export const AI_ENVELOPE_VERSION = "0.1.0" as const;
export const AI_COMMAND_TYPE_BUDGET = "budget_project" as const;
export const AI_COMMAND_TYPE_RESEARCH = "SetResearchPriority" as const;

export const AI_COMMAND_TYPE_DECLARE_WAR = "DeclareWar" as const;
export const AI_COMMAND_TYPE_MOVE_FLEET = "MoveFleet" as const;
export const AI_COMMAND_TYPE_SET_TRADE_DUTY = "SetTradeDuty" as const;
export const AI_COMMAND_TYPE_SET_SUBMARINE_POLICY = "SetSubmarinePolicy" as const;

export type AiCommandType = typeof AI_COMMAND_TYPE_BUDGET | typeof AI_COMMAND_TYPE_RESEARCH;

export interface AiCommandContext {
  readonly campaignId: string;
  readonly turnNumber: SafeInt;
  readonly expectedSnapshotHash: string;
}

function assertNonEmptyString(value: string, name: string): void {
  if (typeof value !== "string" || value.length === 0) {
    throw new AiError({ message: `${name} must be non-empty string` });
  }
}

function assertSafeInt(value: unknown, name: string): asserts value is SafeInt {
  if (typeof value !== "number" || !SafeInt.isSafeInt(value)) {
    throw new AiError({
      message: `${name} must be SafeInt (safe integer), got ${String(value)}`,
    });
  }
}

function encodePart(s: string): string {
  return encodeURIComponent(s);
}

function isHex64(s: string): boolean {
  return /^[0-9a-f]{64}$/i.test(s);
}

export class AiCommandGenerator {
  private readonly campaignId: string;
  private readonly turnNumber: SafeInt;
  private readonly expectedSnapshotHash: string;

  constructor(context: AiCommandContext) {
    assertNonEmptyString(context.campaignId, "campaignId");
    assertSafeInt(context.turnNumber, "turnNumber");
    assertNonEmptyString(context.expectedSnapshotHash, "expectedSnapshotHash");
    if (!isHex64(context.expectedSnapshotHash)) {
      throw new AiError({ message: `expectedSnapshotHash must be 64 hex chars` });
    }
    this.campaignId = context.campaignId;
    this.turnNumber = context.turnNumber;
    this.expectedSnapshotHash = context.expectedSnapshotHash.toLowerCase();
    Object.freeze(this);
  }

  private idempotencyKey(nationId: string, commandType: AiCommandType): string {
    return this.idempotencyKeyFor(nationId, commandType);
  }

  private idempotencyKeyFor(nationId: string, commandType: string): string {
    assertNonEmptyString(nationId, "nationId");
    const turnStr = String(this.turnNumber);
    return `${encodePart(this.campaignId)}/${turnStr}/${encodePart(nationId)}/${encodePart(commandType)}`;
  }

  static buildIdempotencyKey(
    campaignId: string,
    turnNumber: SafeInt,
    nationId: string,
    commandType: AiCommandType,
  ): string {
    assertNonEmptyString(campaignId, "campaignId");
    assertSafeInt(turnNumber, "turnNumber");
    assertNonEmptyString(nationId, "nationId");
    return `${encodePart(campaignId)}/${String(turnNumber)}/${encodePart(nationId)}/${encodePart(commandType)}`;
  }

  private commandIdFromKey(key: string): string {
    return `ai-${sha256Hex(`v0:${key}`).slice(0, 40)}`;
  }

  private deterministicTimestamp(): string {
    const daysOffset = ((this.turnNumber % 365) + 365) % 365;
    const baseMs = Date.UTC(1910, 0, 1);
    const ms = baseMs + daysOffset * 24 * 60 * 60 * 1000;
    return new Date(ms).toISOString();
  }

  buildBudgetCommand(
    nationId: string,
    projectId: string,
    amount: SafeInt,
  ): CommandEnvelope<BudgetProjectCommand> {
    assertNonEmptyString(nationId, "nationId");
    assertNonEmptyString(projectId, "projectId");
    assertSafeInt(amount, "amount");
    if (amount < 1) throw new AiError({ message: `budget amount must be >=1` });

    const key = this.idempotencyKey(nationId, AI_COMMAND_TYPE_BUDGET);
    const envelope: CommandEnvelope<BudgetProjectCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: {
        type: AI_COMMAND_TYPE_BUDGET,
        nationId,
        projectId,
        budget: amount,
      },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<BudgetProjectCommand>;
  }

  buildResearchPriorityCommand(
    nationId: string,
    fieldPriorities: Record<string, SafeInt>,
  ): CommandEnvelope<SetResearchPriorityCommand> {
    assertNonEmptyString(nationId, "nationId");
    if (typeof fieldPriorities !== "object" || fieldPriorities === null) {
      throw new AiError({ message: `fieldPriorities must be object` });
    }
    const copy: Record<string, SafeInt> = {};
    for (const [k, v] of Object.entries(fieldPriorities)) {
      assertNonEmptyString(k, "fieldPriorities key");
      assertSafeInt(v, `fieldPriorities[${k}]`);
      copy[k] = v;
    }
    Object.freeze(copy);

    const key = this.idempotencyKey(nationId, AI_COMMAND_TYPE_RESEARCH);
    const envelope: CommandEnvelope<SetResearchPriorityCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: {
        type: AI_COMMAND_TYPE_RESEARCH,
        nationId,
        fieldPriorities: copy,
      },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<SetResearchPriorityCommand>;
  }

  buildDeclareWarCommand(
    nationId: string,
    targetNationId: string,
  ): CommandEnvelope<DeclareWarCommand> {
    assertNonEmptyString(nationId, "nationId");
    assertNonEmptyString(targetNationId, "targetNationId");
    const key = this.idempotencyKeyFor(nationId, AI_COMMAND_TYPE_DECLARE_WAR);
    const envelope: CommandEnvelope<DeclareWarCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: { type: AI_COMMAND_TYPE_DECLARE_WAR, nationId, targetNationId },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<DeclareWarCommand>;
  }

  buildMoveFleetCommand(
    nationId: string,
    fleetId: string,
    toAreaId: string,
  ): CommandEnvelope<MoveFleetCommand> {
    assertNonEmptyString(nationId, "nationId");
    assertNonEmptyString(fleetId, "fleetId");
    assertNonEmptyString(toAreaId, "toAreaId");
    const key = this.idempotencyKeyFor(nationId, `${AI_COMMAND_TYPE_MOVE_FLEET}:${fleetId}`);
    const envelope: CommandEnvelope<MoveFleetCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: { type: AI_COMMAND_TYPE_MOVE_FLEET, nationId, fleetId, toAreaId },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<MoveFleetCommand>;
  }

  buildSetTradeDutyCommand(
    nationId: string,
    shipIds: readonly string[],
    duty: SetTradeDutyCommand["duty"],
  ): CommandEnvelope<SetTradeDutyCommand> {
    assertNonEmptyString(nationId, "nationId");
    if (shipIds.length === 0) throw new AiError({ message: `shipIds must be non-empty` });
    const key = this.idempotencyKeyFor(nationId, `${AI_COMMAND_TYPE_SET_TRADE_DUTY}:${duty}`);
    const envelope: CommandEnvelope<SetTradeDutyCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: { type: AI_COMMAND_TYPE_SET_TRADE_DUTY, nationId, shipIds: [...shipIds], duty },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<SetTradeDutyCommand>;
  }

  buildDeclareBlockadeCommand(
    nationId: string,
    targetNationId: string,
    areaId: string,
  ): CommandEnvelope<DeclareBlockadeCommand> {
    assertNonEmptyString(nationId, "nationId");
    assertNonEmptyString(targetNationId, "targetNationId");
    assertNonEmptyString(areaId, "areaId");
    const key = this.idempotencyKeyFor(nationId, `DeclareBlockade:${targetNationId}:${areaId}`);
    const envelope: CommandEnvelope<DeclareBlockadeCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: { type: "DeclareBlockade", nationId, targetNationId, areaId },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<DeclareBlockadeCommand>;
  }

  buildSetSubmarinePolicyCommand(
    nationId: string,
    policy: SetSubmarinePolicyCommand["policy"],
  ): CommandEnvelope<SetSubmarinePolicyCommand> {
    assertNonEmptyString(nationId, "nationId");
    const key = this.idempotencyKeyFor(
      nationId,
      `${AI_COMMAND_TYPE_SET_SUBMARINE_POLICY}:${policy}`,
    );
    const envelope: CommandEnvelope<SetSubmarinePolicyCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: { type: AI_COMMAND_TYPE_SET_SUBMARINE_POLICY, nationId, policy },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<SetSubmarinePolicyCommand>;
  }

  buildSubmitDesignCommand(
    nationId: string,
    decisionId: string,
    design: {
      readonly designVersionId: string;
      readonly designFamilyId: string;
      readonly className: string;
      readonly hullType: string;
      readonly machineryType: string;
      readonly draft: unknown;
    },
  ): CommandEnvelope<SubmitDesignCommand> {
    assertNonEmptyString(nationId, "nationId");
    assertNonEmptyString(decisionId, "decisionId");
    assertNonEmptyString(design.designVersionId, "designVersionId");
    assertNonEmptyString(design.hullType, "hullType");
    const key = this.idempotencyKeyFor(nationId, `SubmitDesign:${decisionId}`);
    const envelope: CommandEnvelope<SubmitDesignCommand> = {
      commandId: this.commandIdFromKey(key),
      version: AI_ENVELOPE_VERSION,
      expectedSnapshotHash: this.expectedSnapshotHash,
      idempotencyKey: key,
      timestamp: this.deterministicTimestamp(),
      body: {
        type: "SubmitDesign",
        nationId,
        designVersionId: design.designVersionId,
        designFamilyId: design.designFamilyId,
        className: design.className,
        hullType: design.hullType,
        machineryType: design.machineryType,
        draft: design.draft,
      },
      issuerClass: "AI",
      issuerParticipantId: nationId,
    };
    return Object.freeze(envelope) as CommandEnvelope<SubmitDesignCommand>;
  }
}
