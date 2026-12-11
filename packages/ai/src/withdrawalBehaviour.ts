import { fleetMoveProblem, seaRoute, type CampaignSnapshot } from "@bluewave/campaign";
import { compareCodePoints } from "@bluewave/deterministic";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export interface WarWithdrawal {
  readonly fleetId: string;
  readonly toAreaId: string;
  readonly fromAreaId: string;
  readonly ownShips: number;
  readonly enemyShips: number;
}

type WithdrawalSnapshot = Pick<CampaignSnapshot, "nations" | "world">;

const BP = 10_000;

export const AI_WAR_WITHDRAWAL_FORMULA = "ai_war_withdrawal";
export const AI_WAR_WITHDRAWAL_VERSION = "ai_war_withdrawal_v1";

export function completedShipsIn(
  snapshot: Pick<CampaignSnapshot, "nations">,
  nationId: string,
  areaId: string,
): number {
  let count = 0;
  for (const fleet of snapshot.nations.get(nationId)?.fleets ?? []) {
    for (const ship of fleet.ships) {
      if (!ship.isUnderConstruction && ship.locationAreaId === areaId) count += 1;
    }
  }
  return count;
}

export function isOutmatched(ownShips: number, enemyShips: number, ratioBp: number): boolean {
  return enemyShips > 0 && ownShips * BP < enemyShips * ratioBp;
}

export function decideWarWithdrawals(
  snapshot: WithdrawalSnapshot,
  nationId: string,
  enemyId: string,
  ratioBp: number,
): readonly WarWithdrawal[] {
  const nation = snapshot.nations.get(nationId);
  const home = nation?.homeAreaId;
  if (nation === undefined || home === undefined) return [];
  const withdrawals: WarWithdrawal[] = [];
  for (const fleet of [...nation.fleets].sort((a, b) => compareCodePoints(a.id, b.id))) {
    if (fleet.destinationAreaId !== undefined || fleet.locationAreaId === home) continue;
    const here = fleet.locationAreaId;
    const enemyShips = completedShipsIn(snapshot, enemyId, here);
    const ownShips = completedShipsIn(snapshot, nationId, here);
    if (!isOutmatched(ownShips, enemyShips, ratioBp)) continue;
    if (fleetMoveProblem(snapshot, nationId, fleet.id, home) !== null) continue;
    if (seaRoute(snapshot.world, here, home) === null) continue;
    withdrawals.push({
      fleetId: fleet.id,
      toAreaId: home,
      fromAreaId: here,
      ownShips,
      enemyShips,
    });
  }
  return withdrawals;
}

export function explainWarWithdrawal(
  nationId: string,
  ratioBp: number,
  withdrawal: WarWithdrawal,
): ExplanationTree {
  return new ExplanationBuilder(AI_WAR_WITHDRAWAL_FORMULA, AI_WAR_WITHDRAWAL_VERSION)
    .withInput("nationId", nationId)
    .withInput("fleetId", withdrawal.fleetId)
    .withInput("areaId", withdrawal.fromAreaId)
    .withInput("ownShips", withdrawal.ownShips)
    .withInput("enemyShips", withdrawal.enemyShips)
    .withInput("withdrawalStrengthRatioBp", ratioBp)
    .withInput("retreatToAreaId", withdrawal.toAreaId)
    .withResult(withdrawal.ownShips)
    .withOperation("identity")
    .withSource({ kind: "ruleset", ref: "warDeclaration" })
    .build();
}
