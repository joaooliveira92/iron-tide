import type { CampaignSlot, CampaignSnapshot, TradeProtectionRules } from "@bluewave/campaign";
import type {
  CommandBody,
  CommandEnvelope,
  CommandIdempotencyMap,
  CommandLifecycle,
} from "@bluewave/commands";
import type { WarDeclarationRules } from "@bluewave/content-schema";
import type { Diagnostic } from "@bluewave/diagnostics";
import type { ExplanationTree } from "@bluewave/events";
import type { AiCommandGenerator } from "./aiCommandGenerator.js";
import { decideSubmarinePostureAgainst, liveWarEnemiesOf } from "./submarinePostureBehaviour.js";
import { decideTradeDuty } from "./tradeDutyBehaviour.js";
import { decideWarBlockades, explainWarBlockade } from "./blockadeBehaviour.js";
import { decideWarWithdrawals, explainWarWithdrawal } from "./withdrawalBehaviour.js";
import {
  decideWarDeclaration,
  decideWarSorties,
  explainWarDeclarationThresholds,
  fleetAreasOf,
  warDeclarationThresholds,
} from "./warBehaviour.js";

export interface AiWarOptions {
  readonly rules: WarDeclarationRules;
  readonly tradeProtection?: TradeProtectionRules | undefined;
  readonly playerNationId?: string | undefined;
}

export interface AiWarPlan {
  readonly envelopes: CommandEnvelope<CommandBody>[];
  readonly accepted: CommandEnvelope<CommandBody>[];
  readonly diagnostics: Diagnostic[];
  readonly explanations: ExplanationTree[];
}

function isLiveWarAgainst(snapshot: CampaignSnapshot, nationId: string, enemyId: string): boolean {
  return snapshot.wars.wars.some(
    (w) =>
      (w.status === "ACTIVE" || w.status === "DECLARED_NOT_ACTIVE") &&
      ((w.attackerId === nationId && w.defenderId === enemyId) ||
        (w.attackerId === enemyId && w.defenderId === nationId)),
  );
}

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function warTargetsOf(
  snapshot: CampaignSnapshot,
  nationId: string,
  playerNationId: string | undefined,
): string[] {
  const others = [...snapshot.nations.keys()]
    .filter((id) => id !== nationId && id !== playerNationId)
    .sort(compareCodePoints);
  return playerNationId !== undefined && playerNationId !== nationId
    ? [playerNationId, ...others]
    : others;
}

function declarationTargetOf(
  snapshot: CampaignSnapshot,
  nationId: string,
  options: AiWarOptions,
): string | undefined {
  const targets = warTargetsOf(snapshot, nationId, options.playerNationId);
  if (targets.some((target) => isLiveWarAgainst(snapshot, nationId, target))) return undefined;
  return targets.find((target) => shouldDeclare(snapshot, nationId, target, options));
}

function shouldDeclare(
  snapshot: CampaignSnapshot,
  nationId: string,
  targetId: string,
  options: AiWarOptions,
): boolean {
  if (!decideWarDeclaration(snapshot, nationId, targetId, options.rules).declare) return false;
  if (targetId === options.playerNationId) return true;
  if (nationId < targetId) return true;
  return declarationTargetOf(snapshot, targetId, options) !== nationId;
}

export function planWar(
  generator: AiCommandGenerator,
  snapshot: CampaignSnapshot,
  lifecycle: CommandLifecycle,
  slot: CampaignSlot,
  idempotencyMap: CommandIdempotencyMap,
  nationId: string,
  options: AiWarOptions,
): AiWarPlan {
  const plan: AiWarPlan = { envelopes: [], accepted: [], diagnostics: [], explanations: [] };
  const targets = warTargetsOf(snapshot, nationId, options.playerNationId);
  const fallbackEnemyId = targets[0];
  if (fallbackEnemyId === undefined) return plan;

  const submit = (envelope: CommandEnvelope<CommandBody>): void => {
    plan.envelopes.push(envelope);
    const outcome = lifecycle.process(envelope, snapshot, slot, idempotencyMap);
    if (outcome.type === "success") {
      plan.accepted.push(envelope);
      return;
    }
    const diagnostic = (outcome as { diagnostic?: Diagnostic }).diagnostic;
    plan.diagnostics.push(
      diagnostic ?? {
        code: "AI_UNKNOWN_REJECTION" as Diagnostic["code"],
        severity: "error",
        stage: "ai_planning",
        message: `War command rejected without diagnostic: ${outcome.type}`,
        entityId: nationId,
      },
    );
  };

  let enemyId = targets.find((target) => isLiveWarAgainst(snapshot, nationId, target));
  if (enemyId === undefined) {
    const thresholds = warDeclarationThresholds(snapshot, nationId, options.rules);
    if (thresholds.appliedTraits.length > 0)
      plan.explanations.push(explainWarDeclarationThresholds(nationId, options.rules, thresholds));
    const target = declarationTargetOf(snapshot, nationId, options);
    if (target !== undefined) {
      const before = plan.accepted.length;
      submit(generator.buildDeclareWarCommand(nationId, target));
      if (plan.accepted.length > before) enemyId = target;
    }
  }
  const engaged = enemyId !== undefined;
  const primaryEnemyId = enemyId ?? fallbackEnemyId;

  const withdrawalRatioBp = options.rules.withdrawalStrengthRatioBp;
  const withdrawals =
    engaged && withdrawalRatioBp !== undefined
      ? decideWarWithdrawals(snapshot, nationId, primaryEnemyId, withdrawalRatioBp)
      : [];
  const blockadeMinimumShips = options.rules.blockadeMinimumShips;
  const blockades =
    engaged && blockadeMinimumShips !== undefined
      ? decideWarBlockades(snapshot, nationId, primaryEnemyId, blockadeMinimumShips)
      : [];
  const heldIds = new Set([
    ...withdrawals.map((withdrawal) => withdrawal.fleetId),
    ...blockades.map((blockade) => blockade.fleetId),
  ]);
  const sorties = engaged
    ? decideWarSorties(snapshot, nationId, primaryEnemyId, withdrawalRatioBp).filter(
        (sortie) => !heldIds.has(sortie.fleetId),
      )
    : [];
  if (options.tradeProtection !== undefined) {
    const duty = decideTradeDuty(snapshot, nationId, primaryEnemyId, options.tradeProtection, {
      engaged,
      sortieFleetIds: new Set([...sorties, ...withdrawals].map((order) => order.fleetId)),
      enemyAreas: new Set(fleetAreasOf(snapshot, primaryEnemyId)),
    });
    if (duty.release.length > 0)
      submit(generator.buildSetTradeDutyCommand(nationId, duty.release, "NONE"));
    if (duty.assign.length > 0)
      submit(generator.buildSetTradeDutyCommand(nationId, duty.assign, "TRADE_PROTECTION"));
  }
  if (options.tradeProtection?.submarineThreat !== undefined) {
    const enemies = new Set(liveWarEnemiesOf(snapshot, nationId));
    if (enemyId !== undefined) enemies.add(enemyId);
    const posture = decideSubmarinePostureAgainst(
      snapshot,
      nationId,
      [...enemies],
      primaryEnemyId,
      options.tradeProtection,
    );
    plan.explanations.push(posture.tree);
    if (posture.change) submit(generator.buildSetSubmarinePolicyCommand(nationId, posture.policy));
  }
  if (!engaged) return plan;

  for (const withdrawal of withdrawals) {
    const before = plan.accepted.length;
    submit(generator.buildMoveFleetCommand(nationId, withdrawal.fleetId, withdrawal.toAreaId));
    if (plan.accepted.length > before && withdrawalRatioBp !== undefined)
      plan.explanations.push(explainWarWithdrawal(nationId, withdrawalRatioBp, withdrawal));
  }
  const declared = new Set<string>();
  for (const blockade of blockades) {
    if (blockade.established || declared.has(blockade.areaId)) continue;
    declared.add(blockade.areaId);
    const before = plan.accepted.length;
    submit(generator.buildDeclareBlockadeCommand(nationId, primaryEnemyId, blockade.areaId));
    if (plan.accepted.length > before && blockadeMinimumShips !== undefined)
      plan.explanations.push(
        explainWarBlockade(nationId, primaryEnemyId, blockadeMinimumShips, blockade),
      );
  }
  for (const sortie of sorties) {
    submit(generator.buildMoveFleetCommand(nationId, sortie.fleetId, sortie.toAreaId));
  }
  return plan;
}
