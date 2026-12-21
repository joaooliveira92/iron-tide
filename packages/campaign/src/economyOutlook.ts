import { SafeInt } from "@bluewave/contracts";
import type { AccelerationTerms } from "@bluewave/ship-design";
import { stepBaseGrowth, type BaseGrowthRules } from "./baseGrowth.js";
import { colonyIncomeForNation, type ColonyIncomeRules } from "./colonyIncome.js";
import { monthlyAbsorbable } from "./constructionDraw.js";
import { allocateConstructionFunds } from "./constructionFunding.js";
import {
  fundedResearch,
  monthlyNetBeforeConstruction,
  monthlyRevenue,
  researchCap,
  runwayMonths,
  settleOutflow,
} from "./economy.js";
import { effectiveAppropriationRateBp } from "./eventEffects.js";
import { nationIsAtWar, nationMaintenanceAdders, nationMonthlyMaintenance } from "./maintenance.js";
import { eligibleResearchFields, technologyCatalogueOf } from "./researchEligibility.js";
import { effectiveResearchResources, type ResearchReturnsRules } from "./researchReturns.js";
import type { CampaignSnapshot, NationState } from "./state.js";
import { campaignMonthId } from "./timeline.js";
import { tradeScaledRevenue, type TradeProtectionRules } from "./tradeProtection.js";
import type { UnrestEconomyRules } from "./unrest.js";
import { unrestEconomyDrag } from "./unrestEconomy.js";

export type EconomyStatus = "healthy" | "narrow" | "deficit" | "critical";

export function economyStatus(net: number, revenue: number): EconomyStatus {
  const baseline = revenue > 0 ? revenue : 1;
  if (net * 4 >= baseline) return "healthy";
  if (net >= 0) return "narrow";
  if (net * 10 >= -baseline) return "deficit";
  return "critical";
}

export type ResearchUnfundedReason = "NO_ELIGIBLE_RESEARCH_FIELD" | "ABOVE_CAP";

export interface EconomySettlement {
  readonly carryingPaid: number;
  readonly buildingPaid: number;
  readonly maintenancePaid: number;
  readonly obligationsPaid: number;
  readonly researchPaid: number;
}

export interface OutlookUnrestDrag {
  readonly unrest: number;
  readonly startLevel: number;
  readonly levelsOver: number;
  readonly growthFactorBp: number;
  readonly colonyFactorBp: number;
  readonly colonyDecayFactorBp?: number;
  readonly researchCapShareBp: number;
}

export interface EconomyOutlook {
  readonly revenue: number;
  readonly colonyIncome?: number;
  readonly unrestDrag?: OutlookUnrestDrag;
  readonly obligations: number;
  readonly maintenance: number;
  readonly researchRequested: number;
  readonly plannedResearch: number;
  readonly researchEffective: number;
  readonly researchCap: number;
  readonly researchUnfundedReason?: ResearchUnfundedReason;
  readonly plannedConstruction: number;
  readonly constructionDraws: readonly ConstructionDraw[];
  readonly projectedNet: number;
  readonly shortfall: number;
  readonly obligationShortfall: number;
  readonly status: EconomyStatus;
  readonly monthEndTreasury: number;
  readonly runwayMonths?: number;
  readonly settlement: EconomySettlement;
}

const TERMINAL_OR_HELD = new Set(["COMPLETED", "CANCELLED", "HALTED", "DELAYED"]);

export interface ConstructionDraw {
  readonly projectId: string;
  readonly draw: number;
}

export function constructionDrawByProject(
  nation: NationState,
  snapshot: CampaignSnapshot,
  month: string,
  terms?: AccelerationTerms,
): readonly ConstructionDraw[] {
  const draws: ConstructionDraw[] = [];
  for (const project of nation["constructionProjects"]) {
    if (TERMINAL_OR_HELD.has(project["status"])) continue;
    if (project["foreignContractId"] !== undefined) continue;
    draws.push({
      projectId: project["id"],
      draw: monthlyAbsorbable(
        project,
        project["capacityUnits"] ??
          snapshot["designs"].get(project["designVersionId"])?.["constructionPlan"]?.[
            "capacityUnits"
          ],
        month,
        terms,
      ),
    });
  }
  return draws;
}

export interface EconomyOutlookOptions {
  readonly carryingCostPerHaltedProject?: number;
  readonly acceleration?: AccelerationTerms;
  readonly researchReturns?: ResearchReturnsRules;
  readonly colonyIncome?: ColonyIncomeRules;
  readonly baseGrowth?: BaseGrowthRules;
  readonly unrestEconomy?: UnrestEconomyRules;
  readonly tradeProtection?: TradeProtectionRules;
}

export function economyOutlook(
  snapshot: CampaignSnapshot,
  nationId: string,
  options: EconomyOutlookOptions = {},
): EconomyOutlook | undefined {
  const nation = snapshot["nations"].get(nationId);
  if (nation === undefined) return undefined;

  const month = campaignMonthId(
    snapshot["startYear"],
    snapshot["startMonth"],
    snapshot["turnNumber"] as number,
  );
  const drag = unrestEconomyDrag(options.unrestEconomy, nation);
  const baseResources =
    stepBaseGrowth(
      options.baseGrowth,
      nationId,
      nation["baseResources"],
      month,
      drag.growthFactorBp,
    )?.base ?? nation["baseResources"];
  const revenue = tradeScaledRevenue(
    monthlyRevenue(baseResources, effectiveAppropriationRateBp(nation, month)),
    options.tradeProtection,
    nation["tradeProtection"],
  );
  const maintenance = nationMonthlyMaintenance(
    nation["fleets"],
    nationIsAtWar(snapshot["wars"]["wars"], nationId),
    nationMaintenanceAdders(nation, month),
  );
  const obligations = nation["expenses"];
  const cap = researchCap(revenue, drag.researchCapShareBp);

  const requested = nation["research"]["researchBudget"];
  const hasField =
    eligibleResearchFields(
      nation["research"],
      snapshot["turnNumber"],
      technologyCatalogueOf(snapshot),
    ).length > 0;
  const research = hasField
    ? fundedResearch(requested, revenue, drag.researchCapShareBp)
    : SafeInt.ZERO;
  let unfundedReason: ResearchUnfundedReason | undefined;
  if ((requested as number) > 0 && !hasField) unfundedReason = "NO_ELIGIBLE_RESEARCH_FIELD";
  else if ((requested as number) > (cap as number)) unfundedReason = "ABOVE_CAP";

  const colony = colonyIncomeForNation(
    options.colonyIncome,
    snapshot["world"]["possessions"] ?? [],
    nationId,
    baseResources,
    month,
    drag.colonyFactorBp,
  );
  const colonyAmount = colony?.amount ?? SafeInt.ZERO;

  const net = SafeInt.add(
    monthlyNetBeforeConstruction({ revenue, obligations, maintenance, research }),
    colonyAmount,
  );

  let funds = SafeInt.add(SafeInt.add(nation["treasury"], revenue), colonyAmount);
  const haltedCount = nation["constructionProjects"].filter((p) => p["status"] === "HALTED").length;
  const carrying = settleOutflow(
    SafeInt((options.carryingCostPerHaltedProject ?? 0) * haltedCount),
    funds,
  );
  funds = SafeInt.sub(funds, carrying.paid);
  let shortfall: SafeInt = carrying.shortfall;
  let obligationShortfall: SafeInt = SafeInt.ZERO;
  const constructionRoom = SafeInt.sub(funds, obligations);
  const allocation = allocateConstructionFunds({
    projects: nation["constructionProjects"],
    available: SafeInt(Math.max(0, constructionRoom as number)),
    designs: snapshot["designs"],
    month,
    terms: options.acceleration,
    foreignSkip: new Set(
      nation["constructionProjects"]
        .filter((project) => project["foreignContractId"] !== undefined)
        .map((project) => project["id"]),
    ),
  });
  const construction = allocation.delta;
  const draws = [...allocation.draws]
    .filter(([, draw]) => draw > 0)
    .map(([projectId, draw]) => ({ projectId, draw }));
  funds = SafeInt.sub(funds, construction);
  const paid: Record<"maintenance" | "obligations" | "research", SafeInt> = {
    maintenance: SafeInt.ZERO,
    obligations: SafeInt.ZERO,
    research: SafeInt.ZERO,
  };
  const outflows = [
    ["maintenance", maintenance],
    ["obligations", obligations],
    ["research", research],
  ] as const;
  for (const [key, outflow] of outflows) {
    const settlement = settleOutflow(outflow, funds);
    funds = SafeInt.sub(funds, settlement.paid);
    shortfall = SafeInt.add(shortfall, settlement.shortfall);
    paid[key] = settlement.paid;
    if (key === "obligations") obligationShortfall = settlement.shortfall;
  }

  const runway = runwayMonths(nation["treasury"], net);
  return {
    revenue: revenue as number,
    ...(colony === undefined ? {} : { colonyIncome: colony.amount as number }),
    ...(options.unrestEconomy === undefined
      ? {}
      : {
          unrestDrag: {
            unrest: drag.unrest,
            startLevel: options.unrestEconomy.startLevel,
            levelsOver: drag.levelsOver,
            growthFactorBp: drag.growthFactorBp,
            colonyFactorBp: drag.colonyFactorBp,
            ...(colony === undefined ? {} : { colonyDecayFactorBp: colony.timeFactorBp }),
            researchCapShareBp: drag.researchCapShareBp,
          },
        }),
    obligations: obligations as number,
    maintenance: maintenance as number,
    researchRequested: requested as number,
    plannedResearch: research as number,
    researchEffective: effectiveResearchResources(
      paid.research,
      revenue,
      options.researchReturns,
    ) as number,
    researchCap: cap as number,
    ...(unfundedReason === undefined ? {} : { researchUnfundedReason: unfundedReason }),
    plannedConstruction: construction as number,
    constructionDraws: draws,
    projectedNet: net as number,
    status: economyStatus(net as number, revenue as number),
    shortfall: shortfall as number,
    obligationShortfall: obligationShortfall as number,
    monthEndTreasury: Math.max(0, funds as number),
    ...(runway === undefined ? {} : { runwayMonths: runway }),
    settlement: {
      carryingPaid: carrying.paid as number,
      buildingPaid: construction as number,
      maintenancePaid: paid.maintenance as number,
      obligationsPaid: paid.obligations as number,
      researchPaid: paid.research as number,
    },
  };
}
