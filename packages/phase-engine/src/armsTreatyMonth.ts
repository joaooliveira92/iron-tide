import {
  TENSION_MAX,
  conferenceEligible,
  covertNationIds,
  endTreaty,
  planRatification,
  treatyExpired,
  warBetweenSignatories,
  classForHull,
  type ActiveTreaty,
  type ArmsTreatyEndReason,
  type NationState,
} from "@bluewave/campaign";
import { tryTransitionConstructionProject } from "@bluewave/campaign";
import type { ArmsTreatyRules } from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import { Result } from "effect";
import {
  treatyBreachExposedEvent,
  treatyEndedEvent,
  treatyRatifiedEvent,
} from "./armsTreatyEvents.js";
import {
  budgetChangedEvent,
  constructionProjectCancelledEvent,
  makeLedgerEntry,
} from "./events.js";
import type { PhaseContext } from "./pipeline.js";
import { applyPrestigeChange } from "./prestigeApplication.js";

export const ARMS_TREATY_CONFERENCE_STREAM = "arms_treaty_conference" as const;
export const ARMS_TREATY_DETECTION_STREAM = "arms_treaty_detection" as const;
export const ARMS_TREATY_SALVAGE_CATEGORY = "TREATY_SALVAGE" as const;
const DRAW_RANGE_BP = 10_000;

function draw(
  ctx: PhaseContext,
  family: string,
  entityKey: string,
  chanceBp: number,
  hit: string,
  miss: string,
  context: Readonly<Record<string, unknown>>,
): boolean {
  const value = Math.floor(
    ctx.rng.engine().stream(`${family}/${entityKey}/${ctx.campaignMonth}`).next() * DRAW_RANGE_BP,
  );
  const happened = value < chanceBp;
  const outcome = happened ? hit : miss;
  ctx.randomLedger.record({
    streamId: family,
    entityKey,
    phase: "resolve_diplomacy",
    rulesetVersion: ctx.snapshot.read("rulesetVersion"),
    inputHash: sha256Hex(
      canonicalSerialize({ entityKey, month: ctx.campaignMonth, chanceBp, ...context }),
    ),
    draw: value,
    outcome,
    reasonCode: outcome,
  });
  return happened;
}

function writeTreaty(ctx: PhaseContext, treaty: ActiveTreaty): void {
  ctx.snapshot.write("politics", { ...ctx.snapshot.read("politics"), activeTreaty: treaty });
}

function ratify(ctx: PhaseContext, rules: ArmsTreatyRules): void {
  const nations = new Map(ctx.snapshot.read("nations"));
  const plan = planRatification(rules, ctx.campaignMonth, nations, ctx.snapshot.read("designs"));
  const seq = ctx.nextSeq();
  for (const cancellation of plan.cancellations) {
    const nation = nations.get(cancellation.nationId);
    if (nation === undefined) continue;
    const project = nation.constructionProjects.find((p) => p.id === cancellation.projectId);
    if (project === undefined) continue;
    const transitioned = tryTransitionConstructionProject(project, "CANCELLED");
    if (Result.isFailure(transitioned)) continue;
    const before = nation.treasury;
    const after = SafeInt.add(before, SafeInt(cancellation.refund));
    nations.set(nation.id, {
      ...nation,
      treasury: after,
      constructionProjects: nation.constructionProjects.map((p) =>
        p.id === project.id ? transitioned.success : p,
      ),
    });
    const reason = "Arms treaty salvage of a cancelled build";
    ctx.financialLedger.append(
      makeLedgerEntry(
        nation.id,
        "construction_processing",
        ARMS_TREATY_SALVAGE_CATEGORY,
        SafeInt(cancellation.refund),
        SafeInt(cancellation.refund),
        before,
        after,
        reason,
        ctx.campaignMonth,
      ),
    );
    ctx.eventLedger.append(
      budgetChangedEvent(
        nation.id,
        before,
        after,
        SafeInt(cancellation.refund),
        reason,
        ctx.nextSeq(),
        ctx.campaignMonth,
      ),
    );
    ctx.eventLedger.append(
      constructionProjectCancelledEvent(
        project.id,
        nation.id,
        project.projectType,
        SafeInt(cancellation.paidWork),
        SafeInt(cancellation.refund),
        SafeInt(cancellation.paidWork - cancellation.refund),
        SafeInt(0),
        "ARMS_TREATY_RATIFIED",
        ctx.nextSeq(),
        ctx.campaignMonth,
      ),
    );
  }
  if (plan.cancellations.length > 0) ctx.snapshot.write("nations", nations);
  writeTreaty(ctx, plan.treaty);
  ctx.eventLedger.append(
    treatyRatifiedEvent(
      plan.treaty.signedMonth,
      plan.treaty.expiresMonth,
      plan.treaty.signatories,
      plan.cancellations.length,
      seq,
    ),
  );
}

function conference(ctx: PhaseContext, rules: ArmsTreatyRules): void {
  const politics = ctx.snapshot.read("politics");
  const wars = ctx.snapshot.read("wars").wars;
  if (
    !conferenceEligible(rules, ctx.campaignMonth, politics.relations, wars, politics.activeTreaty)
  )
    return;
  const held = draw(
    ctx,
    ARMS_TREATY_CONFERENCE_STREAM,
    "conference",
    rules.conference.chanceBp,
    "CONFERENCE_HELD",
    "NO_CONFERENCE",
    {},
  );
  if (held) ratify(ctx, rules);
}

export function endActiveTreaty(
  ctx: PhaseContext,
  treaty: ActiveTreaty,
  reason: ArmsTreatyEndReason,
): void {
  writeTreaty(ctx, endTreaty(treaty, ctx.campaignMonth, reason));
  ctx.eventLedger.append(treatyEndedEvent(ctx.campaignMonth, reason, ctx.nextSeq()));
}

function scanCovert(ctx: PhaseContext, treaty: ActiveTreaty): ActiveTreaty {
  const designs = ctx.snapshot.read("designs");
  const found = new Set(treaty.covertDesignIds);
  for (const nationId of treaty.signatories) {
    const nation: NationState | undefined = ctx.snapshot.read("nations").get(nationId);
    if (nation === undefined) continue;
    for (const project of nation.constructionProjects) {
      if (project.type !== "ship" || project.status === "CANCELLED") continue;
      if (project.startedAt < treaty.signedMonth) continue;
      const design = designs.get(project.designVersionId);
      const entry = design === undefined ? undefined : classForHull(treaty, design.hullType);
      if (design === undefined || entry === undefined) continue;
      if (design.normalizedDisplacementKg > entry.maxDisplacementKg)
        found.add(design.designVersionId);
    }
  }
  if (found.size === treaty.covertDesignIds.length) return treaty;
  return { ...treaty, covertDesignIds: [...found].sort() };
}

function expose(ctx: PhaseContext, treaty: ActiveTreaty, nationId: string): ActiveTreaty {
  const politics = ctx.snapshot.read("politics");
  const others = new Set(treaty.signatories.filter((id) => id !== nationId));
  let raised = 0;
  const relations = politics.relations.map((relation) => {
    const other = relation.nationA === nationId ? relation.nationB : relation.nationA;
    const involved =
      (relation.nationA === nationId || relation.nationB === nationId) && others.has(other);
    if (!involved) return relation;
    const tension = Math.min(TENSION_MAX, relation.tension + treaty.cheating.scandalTension);
    raised = Math.max(raised, tension - relation.tension);
    return { ...relation, tension };
  });
  const next: ActiveTreaty = {
    ...treaty,
    exposedNationIds: [...treaty.exposedNationIds, nationId].sort(),
  };
  ctx.snapshot.write("politics", { ...politics, relations, activeTreaty: next });
  const change = applyPrestigeChange(ctx, nationId, "TREATY_SCANDAL", {
    kind: "FIXED_LOSS",
    amount: SafeInt(treaty.cheating.scandalPrestige),
  });
  ctx.eventLedger.append(
    treatyBreachExposedEvent(
      nationId,
      ctx.campaignMonth,
      treaty.cheating.detectionBp,
      raised,
      change === undefined ? 0 : -Number(change.delta),
      ctx.nextSeq(),
    ),
  );
  return next;
}

function maintain(ctx: PhaseContext, treaty: ActiveTreaty): void {
  if (treatyExpired(treaty, ctx.campaignMonth)) return endActiveTreaty(ctx, treaty, "EXPIRED");
  if (warBetweenSignatories(treaty, ctx.snapshot.read("wars").wars))
    return endActiveTreaty(ctx, treaty, "WAR");
  let current = scanCovert(ctx, treaty);
  if (current !== treaty) writeTreaty(ctx, current);
  for (const nationId of covertNationIds(current, ctx.snapshot.read("designs"))) {
    const detected = draw(
      ctx,
      ARMS_TREATY_DETECTION_STREAM,
      nationId,
      current.cheating.detectionBp,
      "COVERT_BREACH_EXPOSED",
      "COVERT_BREACH_HIDDEN",
      { covertDesignIds: current.covertDesignIds },
    );
    if (detected) current = expose(ctx, current, nationId);
  }
}

export function applyArmsTreatyForMonth(ctx: PhaseContext): void {
  const rules = ctx.engineOptions?.armsTreaty;
  if (rules === undefined) return;
  const treaty = ctx.snapshot.read("politics").activeTreaty;
  if (treaty !== undefined && treaty.status === "ACTIVE") maintain(ctx, treaty);
  else conference(ctx, rules);
}
