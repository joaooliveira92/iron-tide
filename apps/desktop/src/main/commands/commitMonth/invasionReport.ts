import type { CampaignSnapshot } from "@bluewave/campaign";
import { invasionResultsOf } from "@bluewave/campaign/invasion-launch";
import { explainInvasionLaunch } from "@bluewave/campaign-engine";
import type { InvasionLaunchRules } from "@bluewave/content-schema";
import type { MonthlyReportInvasion } from "../../../shared/reports-contract.js";

const LAUNCH_OUTCOMES = new Set(["NOT_LAUNCHED", "LAUNCHED", "LANDED", "REPULSED", "UNOPPOSED"]);

export function invasionsFromSnapshot(
  snapshot: CampaignSnapshot,
  month: { readonly year: number; readonly month: number },
  playerNationId: string,
  launch?: InvasionLaunchRules,
): readonly MonthlyReportInvasion[] {
  const monthId = `${month.year}-${String(month.month).padStart(2, "0")}`;
  return invasionResultsOf(snapshot.wars)
    .filter(
      (result) =>
        result.month === monthId &&
        (result.invaderId === playerNationId || result.defenderId === playerNationId),
    )
    .map((result) => ({
      warId: result.warId,
      invaderId: result.invaderId,
      defenderId: result.defenderId,
      areaId: result.areaId,
      outcome: result.outcome,
      marginBp: result.marginBp,
      probabilityBp: result.probabilityBp,
      ...(result.battleId === undefined ? {} : { battleId: result.battleId }),
      ...(result.transferredPossessionIds === undefined
        ? {}
        : { transferredPossessionIds: [...result.transferredPossessionIds] }),
      ...(launch === undefined || !LAUNCH_OUTCOMES.has(result.outcome)
        ? {}
        : { explanation: explainInvasionLaunch(launch, result) }),
    }));
}
