import {
  evaluateInvasionTarget,
  invasionTargetsOf,
  InvasionTargetMissing,
  withInvasionTarget,
  withoutInvasionTarget,
  type CampaignSnapshot,
  type InvasionTarget,
} from "@bluewave/campaign";
import type {
  CancelInvasionTargetCommand,
  CommandBody,
  SelectInvasionTargetCommand,
} from "@bluewave/commands";
import { Result } from "effect";
import type { PhaseContext } from "./pipeline.js";

export const INVASION_DORMANT = "INVASION_DORMANT" as const;

export function storeInvasionTargets(ctx: PhaseContext, targets: readonly InvasionTarget[]): void {
  const current = ctx.snapshot.current;
  const { invasionTargets: _previous, ...wars } = current.wars;
  ctx.snapshot.current = {
    ...current,
    wars: (targets.length === 0
      ? wars
      : { ...wars, invasionTargets: [...targets] }) as CampaignSnapshot["wars"],
  };
}

export function applyInvasionTargetCommand(ctx: PhaseContext, body: CommandBody): boolean {
  if (body["type"] !== "SelectInvasionTarget" && body["type"] !== "CancelInvasionTarget")
    return false;
  const command = body as SelectInvasionTargetCommand | CancelInvasionTargetCommand;
  const refuse = (code: string, message: string) =>
    ctx.collector.addError(code, message, {
      stage: "command-collection",
      entityId: command.nationId,
    });
  const rules = ctx.engineOptions?.invasion;
  if (rules === undefined) {
    refuse(INVASION_DORMANT, "Invasion targets are not available: the section is not authored");
    return true;
  }
  const snapshot = ctx.snapshot.current;
  if (!snapshot.nations.has(command.nationId)) {
    refuse("NATION_NOT_FOUND", `Nation ${command.nationId} not found`);
    return true;
  }
  const targets = invasionTargetsOf(snapshot.wars);
  if (command.type === "CancelInvasionTarget") {
    const held = targets.some((t) => t.warId === command.warId && t.invaderId === command.nationId);
    if (!held) {
      const error = new InvasionTargetMissing({
        warId: command.warId,
        invaderId: command.nationId,
      });
      refuse(error._tag, `No invasion target selected for war ${command.warId}`);
      return true;
    }
    storeInvasionTargets(ctx, withoutInvasionTarget(targets, command.warId, command.nationId));
    return true;
  }
  const evaluated = evaluateInvasionTarget(
    snapshot,
    rules,
    command.warId,
    command.nationId,
    command.areaId,
    ctx.campaignMonth,
  );
  if (Result.isFailure(evaluated)) {
    refuse(evaluated.failure._tag, `Invasion target ${command.areaId} refused`);
    return true;
  }
  storeInvasionTargets(
    ctx,
    withInvasionTarget(targets, {
      warId: command.warId,
      invaderId: command.nationId,
      areaId: command.areaId,
      month: ctx.campaignMonth,
    }),
  );
  return true;
}
