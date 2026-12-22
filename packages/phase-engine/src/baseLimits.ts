import {
  measureBaseLimits,
  reduceCrewQuality,
  type NationState,
  type Ship,
} from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { shipReadinessChangedEvent } from "./events.js";
import type { MonthPhase, PhaseContext, PhaseRunOutcome } from "./pipeline.js";

export const MAINTENANCE_BREAKDOWN_REASON = "MAINTENANCE_BREAKDOWN" as const;

export function runBaseLimitPhase(ctx: PhaseContext): PhaseRunOutcome {
  const rules = ctx.engineOptions?.presence?.baseLimits;
  if (rules === undefined) return { status: "continue" };

  const snapshot = ctx.snapshot.view();
  const over = new Set(measureBaseLimits(snapshot, rules).flatMap((row) => row.overShipIds));
  const flag = { maintenanceAdderBp: SafeInt(rules.maintenanceAdderBp) };
  const reduction = SafeInt(rules.crewQualityReduction);

  let changed = false;
  const updatedNations = new Map<string, NationState>();
  const withBreakdown = (ship: Ship, nationId: string): Ship => {
    const breakdown = rules.breakdown;
    if (breakdown === undefined || ship["readiness"] !== "ACTIVE") return ship;
    const stream = `base_limits/breakdown/${nationId}/${ship["id"]}/${ctx.campaignMonth}`;
    const draw = ctx.rng.engine().stream(stream).next();
    if (Math.floor(draw * 10_000) >= breakdown.chanceBp) return ship;
    changed = true;
    ctx.eventLedger.append(
      shipReadinessChangedEvent(
        ship["id"],
        nationId,
        "ACTIVE",
        "REPAIR",
        MAINTENANCE_BREAKDOWN_REASON,
        ship["crewQuality"],
        ctx.nextSeq(),
        ctx.campaignMonth,
      ),
    );
    return { ...ship, readiness: "REPAIR", repairMonthsRemaining: SafeInt(breakdown.repairMonths) };
  };
  for (const [nationId, nation] of snapshot.nations) {
    if (!nation["isPlayable"] && !nation["isAI"]) {
      updatedNations.set(nationId, nation);
      continue;
    }
    const fleets = nation["fleets"].map((fleet) => ({
      ...fleet,
      ships: fleet["ships"].map((ship): Ship => {
        if (over.has(ship["id"])) {
          const crewQuality = reduceCrewQuality(ship["crewQuality"], reduction);
          if (
            ship["overBase"]?.maintenanceAdderBp === flag.maintenanceAdderBp &&
            crewQuality === ship["crewQuality"]
          ) {
            return withBreakdown(ship, nationId);
          }
          changed = true;
          return withBreakdown({ ...ship, crewQuality, overBase: { ...flag } }, nationId);
        }
        if (ship["overBase"] === undefined) return ship;
        changed = true;
        const cleared: Ship = { ...ship };
        delete cleared.overBase;
        return cleared;
      }),
    }));
    updatedNations.set(nationId, { ...nation, fleets });
  }
  if (changed) ctx.snapshot.write("nations", updatedNations);
  return { status: "continue" };
}

export const baseLimitsPhase: MonthPhase = {
  id: "base_limits",
  name: "Base Limits",
  permissions: { reads: ["nations", "world"], writes: ["nations"], rng: true },
  run: runBaseLimitPhase,
};
