import {
  amphibiousTechsOf,
  battleReadiness,
  evaluateInvasionTarget,
  INVASION_LAUNCH_STREAM,
  invasionLaunchProbabilityBp,
  invasionMarginBp,
  invasionResultsOf,
  invasionTargetsOf,
  invasionTheater,
  isShipOperational,
  withInvasionResult,
  type CampaignSnapshot,
  type InvasionResult,
  type InvasionTarget,
  type Ship,
} from "@bluewave/campaign";
import type { InvasionLaunchRules, InvasionRules } from "@bluewave/content-schema";
import { BATTLE_READINESS_FLOOR, type ScriptedEngagement } from "@bluewave/combat/generation";
import { Result } from "effect";
import { transferArea } from "./areaTransfer.js";
import { storeInvasionTargets } from "./invasionTarget.js";
import type { PhaseContext } from "./pipeline.js";
import { createRaiderDraw } from "./raiderDisposition.js";

export const INVASION_LAUNCH_REASON = "INVASION_LAUNCH";

export function canFightInTheater(ship: Ship): boolean {
  return (
    isShipOperational(ship) &&
    ship.readiness === "ACTIVE" &&
    ship.inBattleId === undefined &&
    ship.internment === undefined &&
    ship.fuelShortage !== true &&
    battleReadiness(ship.crewQuality) >= BATTLE_READINESS_FLOOR
  );
}

export function invasionBattleId(warId: string, areaId: string, month: string): string {
  return `battle_${warId}_${areaId}_invasion_${month}`;
}

export function recordInvasionResult(ctx: PhaseContext, result: InvasionResult): void {
  const current = ctx.snapshot.current;
  ctx.snapshot.current = {
    ...current,
    wars: {
      ...current.wars,
      invasionResults: withInvasionResult(invasionResultsOf(current.wars), result),
    },
  } as CampaignSnapshot;
}

export function completeInvasion(ctx: PhaseContext, result: InvasionResult): InvasionResult {
  const transferred = transferArea(
    ctx.snapshot.current,
    {
      areaId: result.areaId,
      toNationId: result.invaderId,
      fromNationId: result.defenderId,
      warId: result.warId,
      campaignMonth: ctx.campaignMonth,
      repositionFleets: true,
    },
    { nextSeq: ctx.nextSeq, append: (event) => ctx.eventLedger.append(event) },
  );
  ctx.snapshot.current = transferred.snapshot;
  const done: InvasionResult = { ...result, transferredPossessionIds: transferred.possessionIds };
  recordInvasionResult(ctx, done);
  storeInvasionTargets(
    ctx,
    invasionTargetsOf(ctx.snapshot.current.wars).filter(
      (t) => !(t.warId === result.warId && t.invaderId === result.invaderId),
    ),
  );
  return done;
}

function ownerOf(snapshot: CampaignSnapshot, areaId: string, enemies: readonly string[]) {
  return (snapshot.world.possessions ?? [])
    .filter((p) => p.areaId === areaId && enemies.includes(p.nationId))
    .map((p) => p.nationId)
    .sort()[0];
}

function launchOne(
  ctx: PhaseContext,
  rules: InvasionRules & { readonly launch: InvasionLaunchRules },
  target: InvasionTarget,
  draw: ReturnType<typeof createRaiderDraw>,
): ScriptedEngagement | undefined {
  const snapshot = ctx.snapshot.current;
  const month = ctx.campaignMonth;
  const war = snapshot.wars.wars.find((w) => w.id === target.warId);
  if (war === undefined || war.status !== "ACTIVE") return undefined;
  const attackerSide = war.attackerSideMembers.includes(target.invaderId);
  const enemies = attackerSide ? war.defenderSideMembers : war.attackerSideMembers;
  const defenderId = ownerOf(snapshot, target.areaId, enemies);
  if (defenderId === undefined) {
    storeInvasionTargets(
      ctx,
      invasionTargetsOf(snapshot.wars).filter((t) => t !== target),
    );
    return undefined;
  }
  const evaluated = evaluateInvasionTarget(
    snapshot,
    rules,
    war.id,
    target.invaderId,
    target.areaId,
    month,
  );
  if (Result.isFailure(evaluated)) return undefined;
  const theater = invasionTheater({
    snapshot,
    rules,
    invaderId: target.invaderId,
    defenderId,
    areaId: target.areaId,
    month,
    canFight: canFightInTheater,
  });
  const marginBp = invasionMarginBp(theater.invaderStrength, theater.defenderStrength);
  const invader = snapshot.nations.get(target.invaderId);
  const techs = invader === undefined ? 0 : amphibiousTechsOf(snapshot.world.technologies, invader);
  const probabilityBp = invasionLaunchProbabilityBp(rules.launch, marginBp, techs);
  const base = {
    warId: war.id,
    invaderId: target.invaderId,
    defenderId,
    areaId: target.areaId,
    month,
    marginBp,
    probabilityBp,
  };
  if (probabilityBp === 0) {
    recordInvasionResult(ctx, { ...base, outcome: "NO_SUPERIORITY" });
    return undefined;
  }
  const drawBp = draw(
    INVASION_LAUNCH_STREAM,
    `${war.id}/${target.areaId}/${month}`,
    probabilityBp,
    INVASION_LAUNCH_REASON,
    (value) => (value < probabilityBp ? "LAUNCH" : "HOLD"),
    { invaderId: target.invaderId, marginBp, techs },
  );
  if (drawBp >= probabilityBp) {
    recordInvasionResult(ctx, { ...base, drawBp, outcome: "NOT_LAUNCHED" });
    return undefined;
  }
  if (theater.defenderShipIds.length === 0) {
    completeInvasion(ctx, { ...base, drawBp, outcome: "UNOPPOSED" });
    return undefined;
  }
  recordInvasionResult(ctx, {
    ...base,
    drawBp,
    outcome: "LAUNCHED",
    battleId: invasionBattleId(war.id, target.areaId, month),
  });
  return {
    missionType: "INVASION",
    engagementKind: "ORDINARY",
    warId: war.id,
    areaId: target.areaId,
    attackerNationId: target.invaderId,
    defenderNationId: defenderId,
    attackerShipIds: theater.invaderShipIds,
    defenderShipIds: theater.defenderShipIds,
  };
}

export function runInvasionLaunches(ctx: PhaseContext): ScriptedEngagement[] {
  const rules = ctx.engineOptions?.invasion;
  if (rules?.launch === undefined) return [];
  const targets = invasionTargetsOf(ctx.snapshot.current.wars);
  if (targets.length === 0) return [];
  const draw = createRaiderDraw(ctx, "battle_generation");
  const launches: ScriptedEngagement[] = [];
  for (const target of targets) {
    const launched = launchOne(ctx, { ...rules, launch: rules.launch }, target, draw);
    if (launched !== undefined) launches.push(launched);
  }
  return launches;
}
