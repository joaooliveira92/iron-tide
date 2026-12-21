import type { CampaignSnapshot } from "@bluewave/campaign";
import { compareCodePoints } from "@bluewave/deterministic";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

import { completedShipsIn } from "./withdrawalBehaviour.js";

export interface WarBlockade {
  readonly fleetId: string;
  readonly areaId: string;
  readonly ownShips: number;
  readonly enemyShips: number;
  readonly established: boolean;
}

type BlockadeSnapshot = Pick<CampaignSnapshot, "nations" | "wars" | "world">;

export const AI_WAR_BLOCKADE_FORMULA = "ai_war_blockade";
export const AI_WAR_BLOCKADE_VERSION = "ai_war_blockade_v1";

export function decideWarBlockades(
  snapshot: BlockadeSnapshot,
  nationId: string,
  enemyId: string,
  minimumShips: number,
): readonly WarBlockade[] {
  const nation = snapshot.nations.get(nationId);
  if (nation === undefined) return [];
  const enemyAreas = new Set(
    snapshot.world.areas.filter((area) => area.controller === enemyId).map((area) => area.id),
  );
  const blockades: WarBlockade[] = [];
  for (const fleet of [...nation.fleets].sort((a, b) => compareCodePoints(a.id, b.id))) {
    const area = fleet.locationAreaId;
    if (fleet.destinationAreaId !== undefined || !enemyAreas.has(area)) continue;
    const ownShips = completedShipsIn(snapshot, nationId, area);
    const enemyShips = completedShipsIn(snapshot, enemyId, area);
    if (ownShips < minimumShips || ownShips <= enemyShips) continue;
    if (!fleet.ships.some((ship) => !ship.isUnderConstruction)) continue;
    const established = snapshot.wars.blockadeState.some(
      (b) => b.blockaderId === nationId && b.blockadedNationId === enemyId && b.areaId === area,
    );
    blockades.push({ fleetId: fleet.id, areaId: area, ownShips, enemyShips, established });
  }
  return blockades;
}

export function explainWarBlockade(
  nationId: string,
  enemyId: string,
  minimumShips: number,
  blockade: WarBlockade,
): ExplanationTree {
  return new ExplanationBuilder(AI_WAR_BLOCKADE_FORMULA, AI_WAR_BLOCKADE_VERSION)
    .withInput("nationId", nationId)
    .withInput("enemyId", enemyId)
    .withInput("areaId", blockade.areaId)
    .withInput("ownShips", blockade.ownShips)
    .withInput("enemyShips", blockade.enemyShips)
    .withInput("blockadeMinimumShips", minimumShips)
    .withResult(blockade.ownShips)
    .withOperation("identity")
    .withSource({ kind: "ruleset", ref: "warDeclaration" })
    .build();
}
