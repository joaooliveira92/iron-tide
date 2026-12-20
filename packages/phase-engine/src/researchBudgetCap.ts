import {
  monthlyRevenue,
  researchCap,
  researchCapShareBpFor,
  type NationState,
  type UnrestEconomyRules,
} from "@bluewave/campaign";
import type { SetBudgetAllocationCommand } from "@bluewave/commands";
import type { DiagnosticCollector } from "@bluewave/diagnostics";

export function researchBudgetWithinCap(
  nation: NationState,
  body: SetBudgetAllocationCommand,
  collector: DiagnosticCollector,
  unrestEconomy: UnrestEconomyRules | undefined,
): boolean {
  const capShareBp = researchCapShareBpFor(unrestEconomy, nation);
  const cap = researchCap(
    monthlyRevenue(nation["baseResources"], body["appropriationRateBp"]),
    capShareBp,
  );
  if ((body["researchBudget"] as number) <= (cap as number)) return true;
  collector.addError(
    "RESEARCH_ABOVE_CAP",
    `Nation ${body["nationId"]} research budget ${String(body["researchBudget"])} exceeds the cap of ${String(cap)} (${String(capShareBp / 100)}% of monthly revenue at ${String(body["appropriationRateBp"])} bp)`,
    { stage: "command_collection", entityId: body["nationId"] },
  );
  return false;
}
