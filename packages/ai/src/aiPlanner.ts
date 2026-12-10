import type { CampaignSlot, CampaignSnapshot, NationState } from "@bluewave/campaign";
import type {
  CommandBody,
  CommandEnvelope,
  CommandIdempotencyMap,
  CommandLifecycle,
} from "@bluewave/commands";
import {
  type AiPostureRules,
  CANONICAL_RESEARCH_FIELD_IDS,
  MAX_HIGH_PRIORITY_FIELDS,
  RESEARCH_FIELD_PRIORITY_WEIGHTS,
} from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import type { Diagnostic } from "@bluewave/diagnostics";
import type { ExplanationTree } from "@bluewave/events";
import type { RandomEngine } from "@bluewave/random";
import { drawUniform } from "@bluewave/random";
import {
  AI_COMMAND_TYPE_BUDGET,
  AI_COMMAND_TYPE_RESEARCH,
  AiCommandGenerator,
} from "./aiCommandGenerator.js";
import { type AiWarOptions, planWar } from "./aiWarPlanner.js";
import {
  applyResearchFocus,
  explainBudgetChoice,
  explainResearchChoice,
  prefersShipProjects,
  researchFocusFields,
  rivalOf,
  shipPreferringTraitsOf,
} from "./aiPosture.js";
import { AiError } from "./errors.js";

export const AI_RNG_STREAM_PREFIX = "ai/planning:" as const;

export interface AiPlanningResult {
  readonly envelopes: readonly CommandEnvelope<CommandBody>[];
  readonly accepted: readonly CommandEnvelope<CommandBody>[];
  readonly diagnostics: readonly Diagnostic[];
  readonly explanations?: readonly ExplanationTree[];
}

interface PlannedCommand {
  readonly command: CommandEnvelope<CommandBody>;
  readonly explanation: ExplanationTree | undefined;
}

function assertSafeInt(n: unknown): number {
  if (typeof n !== "number" || !SafeInt.isSafeInt(n)) {
    throw new AiError({ message: "Not SafeInt" });
  }
  return n;
}

function safeSub(a: SafeInt, b: SafeInt): SafeInt {
  const r = a - b;
  if (!SafeInt.isSafeInt(r)) throw new AiError({ message: `SafeInt overflow sub` });
  return r;
}

function safeMin(a: SafeInt, b: SafeInt): SafeInt {
  return a <= b ? a : b;
}

function encodeStreamPart(s: string): string {
  return encodeURIComponent(s);
}

export class AiPlanner {
  generate(
    snapshot: CampaignSnapshot,
    engine: RandomEngine,
    lifecycle: CommandLifecycle,
    slot: CampaignSlot,
    idempotencyMap: CommandIdempotencyMap,
    researchAllocation?: Readonly<Record<string, number>>,
    warOptions?: AiWarOptions,
    posture?: AiPostureRules,
  ): AiPlanningResult {
    const envelopes: CommandEnvelope<CommandBody>[] = [];
    const accepted: CommandEnvelope<CommandBody>[] = [];
    const diagnostics: Diagnostic[] = [];
    const explanations: ExplanationTree[] = [];

    const slotType = (slot as { type?: string }).type;
    if (
      slotType !== undefined &&
      slotType !== "AI" &&
      (slot as unknown as { controller?: string }).controller !== "AI"
    ) {
      if (slotType === "HUMAN" || slotType === "PLAYER") {
        return { envelopes, accepted, diagnostics };
      }
    }

    const nationId = (slot as { nationId: string }).nationId;
    if (typeof nationId !== "string" || nationId.length === 0) {
      diagnostics.push({
        code: "AI_SLOT_INVALID" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Invalid slot.nationId`,
        entityId: String(nationId),
      });
      return { envelopes, accepted, diagnostics };
    }

    const nations = (snapshot as unknown as { nations: Map<string, NationState> }).nations;
    if (!(nations instanceof Map)) {
      diagnostics.push({
        code: "AI_SNAPSHOT_INVALID" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Snapshot nations is not a Map`,
        entityId: nationId,
      });
      return { envelopes, accepted, diagnostics };
    }

    const nation = nations.get(nationId);
    if (!nation) {
      diagnostics.push({
        code: "AI_NATION_MISSING" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Nation ${nationId} not found for AI planning`,
        entityId: nationId,
      });
      return { envelopes, accepted, diagnostics };
    }

    let generator: AiCommandGenerator;
    try {
      generator = new AiCommandGenerator({
        campaignId: snapshot.campaignId,
        turnNumber: snapshot.turnNumber,
        expectedSnapshotHash: sha256Hex(canonicalSerialize(snapshot)),
      });
    } catch (e) {
      diagnostics.push({
        code: "AI_HASH_FAILED" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Failed to hash snapshot: ${e instanceof Error ? e.message : String(e)}`,
        entityId: nationId,
      });
      return { envelopes, accepted, diagnostics };
    }

    try {
      const budget = this.buildBudgetCommand(
        nationId,
        nation,
        engine,
        generator,
        rivalOf(snapshot, nationId, posture),
        posture,
      );
      if (budget) {
        envelopes.push(budget.command);
        const outcome = lifecycle.process(budget.command, snapshot, slot, idempotencyMap);
        if (outcome.type === "success") {
          accepted.push(budget.command);
          if (budget.explanation) explanations.push(budget.explanation);
        } else {
          const diag = (outcome as { diagnostic?: Diagnostic }).diagnostic;
          if (diag) diagnostics.push(diag);
          else
            diagnostics.push({
              code: "AI_UNKNOWN_REJECTION" as Diagnostic["code"],
              severity: "error",
              stage: "ai_planning",
              message: `Budget command rejected without diagnostic: ${outcome.type}`,
              entityId: nationId,
            });
        }
      }
    } catch (e) {
      diagnostics.push({
        code: "AI_BUDGET_FAILED" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Budget planning failed: ${e instanceof Error ? e.message : String(e)}`,
        entityId: nationId,
      });
    }

    try {
      const research = this.buildResearchPriorityCommand(
        nationId,
        engine,
        generator,
        researchAllocation,
        nation,
        rivalOf(snapshot, nationId, posture),
        posture,
      );
      if (research) {
        envelopes.push(research.command);
        const outcome = lifecycle.process(research.command, snapshot, slot, idempotencyMap);
        if (outcome.type === "success") {
          accepted.push(research.command);
          if (research.explanation) explanations.push(research.explanation);
        } else {
          const diag = (outcome as { diagnostic?: Diagnostic }).diagnostic;
          if (diag) diagnostics.push(diag);
          else
            diagnostics.push({
              code: "AI_UNKNOWN_REJECTION" as Diagnostic["code"],
              severity: "error",
              stage: "ai_planning",
              message: `Research command rejected without diagnostic: ${outcome.type}`,
              entityId: nationId,
            });
        }
      }
    } catch (e) {
      diagnostics.push({
        code: "AI_RESEARCH_FAILED" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `Research planning failed: ${e instanceof Error ? e.message : String(e)}`,
        entityId: nationId,
      });
    }

    if (warOptions !== undefined) {
      try {
        const war = planWar(
          generator,
          snapshot,
          lifecycle,
          slot,
          idempotencyMap,
          nationId,
          warOptions,
        );
        envelopes.push(...war.envelopes);
        accepted.push(...war.accepted);
        diagnostics.push(...war.diagnostics);
        explanations.push(...war.explanations);
      } catch (e) {
        diagnostics.push({
          code: "AI_WAR_FAILED" as Diagnostic["code"],
          severity: "error",
          stage: "ai_planning",
          message: `War planning failed: ${e instanceof Error ? e.message : String(e)}`,
          entityId: nationId,
        });
      }
    }

    return {
      envelopes,
      accepted,
      diagnostics,
      ...(explanations.length > 0 ? { explanations } : {}),
    };
  }

  private buildBudgetCommand(
    nationId: string,
    nation: NationState,
    engine: RandomEngine,
    generator: AiCommandGenerator,
    rivalId: string | undefined,
    posture: AiPostureRules | undefined,
  ): PlannedCommand | undefined {
    const hasRival = rivalId !== undefined;
    const projects = (nation as { constructionProjects?: unknown }).constructionProjects;
    if (!Array.isArray(projects)) return undefined;

    const treasury = (nation as { treasury: SafeInt }).treasury;
    let treasuryNum: number;
    try {
      treasuryNum = treasury;
    } catch {
      return undefined;
    }
    if (!Number.isSafeInteger(treasuryNum) || treasuryNum < 0) return undefined;
    if (treasuryNum < 1) return undefined;

    const legal: Array<{ projectId: string; maxAmount: SafeInt }> = [];
    for (const p of projects) {
      const proj = p as {
        id?: unknown;
        status?: unknown;
        totalWork?: unknown;
        completedWork?: unknown;
      };
      if (typeof proj.id !== "string" || proj.id.length === 0) continue;
      if (proj.status === "COMPLETED" || proj.status === "HALTED" || proj.status === "DELAYED")
        continue;
      try {
        const totalWork = proj.totalWork as SafeInt;
        const completedWork = proj.completedWork as SafeInt;
        assertSafeInt(totalWork);
        assertSafeInt(completedWork);
        const remainingWork = safeSub(totalWork, completedWork);
        if (remainingWork <= 0) continue;
        const maxAmount = safeMin(treasury, remainingWork);
        if (maxAmount < 1) continue;
        legal.push({ projectId: proj.id, maxAmount });
      } catch {
        continue;
      }
    }

    if (legal.length === 0) return undefined;

    legal.sort((a, b) => (a.projectId < b.projectId ? -1 : a.projectId > b.projectId ? 1 : 0));
    const legalCount = legal.length;
    if (prefersShipProjects(nation.traits ?? [], hasRival, posture)) {
      const shipIds = new Set(
        projects
          .filter((p) => (p as { type?: unknown }).type === "ship")
          .map((p) => (p as { id: string }).id),
      );
      const ships = legal.filter((c) => shipIds.has(c.projectId));
      if (ships.length > 0) legal.splice(0, legal.length, ...ships);
    }

    let stream: ReturnType<RandomEngine["stream"]>;
    try {
      stream = engine.stream(
        `${AI_RNG_STREAM_PREFIX}${encodeStreamPart(nationId)}:${AI_COMMAND_TYPE_BUDGET}`,
      );
    } catch {
      return undefined;
    }

    const indexSafe = drawUniform(stream, SafeInt.ZERO, SafeInt(legal.length - 1));
    const index = indexSafe;
    const chosen = legal[index];
    if (!chosen) return undefined;

    const amount = drawUniform(stream, SafeInt.ONE, chosen.maxAmount);
    const explanation =
      posture === undefined
        ? undefined
        : explainBudgetChoice({
            nationId,
            rivalId,
            rivalTensionFloor: posture.rivalTensionFloor,
            shipTraits: shipPreferringTraitsOf(nation.traits ?? [], posture),
            legalProjects: legalCount,
            candidateProjects: legal.length,
            projectId: chosen.projectId,
            amount,
          });
    return {
      command: generator.buildBudgetCommand(nationId, chosen.projectId, amount),
      explanation,
    };
  }

  private buildResearchPriorityCommand(
    nationId: string,
    engine: RandomEngine,
    generator: AiCommandGenerator,
    allocation: Readonly<Record<string, number>> | undefined,
    nation: NationState,
    rivalId: string | undefined,
    posture: AiPostureRules | undefined,
  ): PlannedCommand | undefined {
    const hasRival = rivalId !== undefined;
    const fields = CANONICAL_RESEARCH_FIELD_IDS;
    if (allocation !== undefined) {
      const priorities: Record<string, SafeInt> = {};
      let complete = true;
      for (const field of fields) {
        const v = allocation[field];
        if (v !== 1 && v !== 2 && v !== 4) {
          complete = false;
          break;
        }
        priorities[field] = SafeInt(v);
      }
      if (complete) {
        const focus = researchFocusFields(nation.traits ?? [], hasRival, posture);
        const high = new Set(fields.filter((f) => priorities[f] === 4));
        const focused = applyResearchFocus(high, focus);
        if (focus.length > 0) {
          for (const field of fields) {
            if (focused.has(field))
              priorities[field] = SafeInt(RESEARCH_FIELD_PRIORITY_WEIGHTS.HIGH);
            else if (high.has(field))
              priorities[field] = SafeInt(RESEARCH_FIELD_PRIORITY_WEIGHTS.MEDIUM);
          }
        }
        const explanation =
          posture === undefined
            ? undefined
            : explainResearchChoice({
                nationId,
                rivalId,
                rivalTensionFloor: posture.rivalTensionFloor,
                traits: nation.traits ?? [],
                focus,
                high: focused,
              });
        return {
          command: generator.buildResearchPriorityCommand(nationId, priorities),
          explanation,
        };
      }
    }
    const n = fields.length;
    const maxHighClamped = Math.max(1, Math.min(MAX_HIGH_PRIORITY_FIELDS, n));

    let stream: ReturnType<RandomEngine["stream"]>;
    try {
      stream = engine.stream(
        `${AI_RNG_STREAM_PREFIX}${encodeStreamPart(nationId)}:${AI_COMMAND_TYPE_RESEARCH}`,
      );
    } catch {
      return undefined;
    }

    const highCountSafe = drawUniform(stream, SafeInt.ONE, SafeInt(maxHighClamped));
    const highCount = highCountSafe;

    const shuffled: string[] = [...fields];
    for (let i = 0; i < highCount; i++) {
      const jSafe = drawUniform(stream, SafeInt(i), SafeInt(n - 1));
      const j = jSafe;
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }
    const focus = researchFocusFields(nation.traits ?? [], hasRival, posture);
    const highSet = applyResearchFocus(new Set(shuffled.slice(0, highCount)), focus);
    const explanation =
      posture === undefined
        ? undefined
        : explainResearchChoice({
            nationId,
            rivalId,
            rivalTensionFloor: posture.rivalTensionFloor,
            traits: nation.traits ?? [],
            focus,
            high: highSet,
          });

    const fieldPriorities: Record<string, SafeInt> = {};
    for (const field of fields) {
      fieldPriorities[field] = highSet.has(field)
        ? SafeInt(RESEARCH_FIELD_PRIORITY_WEIGHTS.HIGH)
        : SafeInt(RESEARCH_FIELD_PRIORITY_WEIGHTS.MEDIUM);
    }

    return {
      command: generator.buildResearchPriorityCommand(nationId, fieldPriorities),
      explanation,
    };
  }
}
