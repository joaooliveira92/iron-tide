import { invasionResultsOf, type CampaignSnapshot } from "@bluewave/campaign";
import type { ScriptedEngagement } from "@bluewave/combat/generation";
import { invasionBattleId, recordInvasionResult } from "./invasionLaunch.js";
import type { PhaseContext } from "./pipeline.js";

export function isScriptedManifest(manifest: {
  readonly missionType: string;
  readonly engagementKind?: string | undefined;
}): boolean {
  return manifest.missionType === "INVASION" || manifest.engagementKind === "SURPRISE_ATTACK";
}

export function fleetsHolding(
  snapshot: CampaignSnapshot,
  nationId: string,
  assetIds: readonly string[],
): string[] {
  const nation = snapshot.nations.get(nationId);
  if (nation === undefined) return [];
  const assets = new Set(assetIds);
  return nation.fleets
    .filter((fleet) => fleet.ships.some((ship) => assets.has(ship.id)))
    .map((fleet) => fleet.id);
}

export function withdrawUnassembledInvasions(
  ctx: PhaseContext,
  engagements: readonly ScriptedEngagement[],
  battleIds: readonly string[],
): void {
  for (const engagement of engagements) {
    if (engagement.missionType !== "INVASION") continue;
    const battleId = invasionBattleId(engagement.warId, engagement.areaId, ctx.campaignMonth);
    if (battleIds.includes(battleId)) continue;
    const entry = invasionResultsOf(ctx.snapshot.current.wars).find((r) => r.battleId === battleId);
    if (entry !== undefined) {
      const { battleId: _withdrawn, ...rest } = entry;
      recordInvasionResult(ctx, { ...rest, outcome: "NOT_LAUNCHED" });
    }
  }
}
