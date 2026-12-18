import type { CampaignSnapshot } from "@bluewave/campaign";
import { invasionResultsOf } from "@bluewave/campaign/invasion-launch";
import type { MonthlyReportInvasion } from "../../../shared/reports-contract.js";

export function invasionsFromSnapshot(
  snapshot: CampaignSnapshot,
  month: { readonly year: number; readonly month: number },
  playerNationId: string,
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
    }));
}
