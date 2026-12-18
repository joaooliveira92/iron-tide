import { invasionResultsOf } from "@bluewave/campaign";
import { completeInvasion, recordInvasionResult } from "./invasionLaunch.js";
import type { PhaseContext } from "./pipeline.js";

export function settleInvasionBattles(ctx: PhaseContext, battleIds: readonly string[]): void {
  for (const battleId of [...battleIds].sort()) {
    const snapshot = ctx.snapshot.current;
    const battle = snapshot.wars.battles.find((b) => b.id === battleId);
    if (battle === undefined || battle.phase !== "resolved") continue;
    const manifest = (snapshot.wars.battleManifests ?? []).find(
      (m) => m.manifestHash === battle.manifestHash,
    );
    if (manifest === undefined || manifest.missionType !== "INVASION") continue;
    const entry = invasionResultsOf(snapshot.wars).find((r) => r.battleId === battleId);
    if (entry === undefined) continue;
    if (entry.outcome === "LANDED") completeInvasion(ctx, entry);
    else if (entry.outcome === "LAUNCHED")
      recordInvasionResult(ctx, { ...entry, outcome: "REPULSED" });
  }
}
