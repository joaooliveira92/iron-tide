import {
  activeTreatyOf,
  checkOrderAgainstTreaty,
  type CampaignSnapshot,
  type CompiledDesignVersion,
  type NationState,
} from "@bluewave/campaign";

export interface TreatyOrderRejection {
  readonly reason: string;
  readonly diagnostic: string;
}

export function treatyOrderRejection(
  snapshot: Pick<CampaignSnapshot, "politics" | "designs">,
  nation: NationState,
  design: CompiledDesignVersion,
  replacedShipId?: string,
): TreatyOrderRejection | undefined {
  const treaty = activeTreatyOf(snapshot.politics);
  if (treaty === undefined) return undefined;
  const counted =
    replacedShipId === undefined
      ? nation
      : {
          ...nation,
          fleets: nation.fleets.map((fleet) => ({
            ...fleet,
            ships: fleet.ships.filter((ship) => ship.id !== replacedShipId),
          })),
        };
  const verdict = checkOrderAgainstTreaty(treaty, counted, design, snapshot.designs);
  if (verdict.ok) return undefined;
  const rejection = verdict.rejection;
  switch (rejection._tag) {
    case "TreatyDisplacementExceeded":
      return {
        reason: "TREATY_DISPLACEMENT_EXCEEDED",
        diagnostic: `The arms treaty caps ${rejection.classId} ships at ${String(rejection.limitKg)} kg; design ${design.designVersionId} displaces ${String(rejection.displacementKg)} kg`,
      };
    case "TreatyCaliberExceeded":
      return {
        reason: "TREATY_CALIBER_EXCEEDED",
        diagnostic: `The arms treaty caps ${rejection.classId} guns at ${String(rejection.limitUm)} um; design ${design.designVersionId} mounts ${String(rejection.caliberUm)} um`,
      };
    case "TreatyQuotaExceeded":
      return {
        reason: "TREATY_QUOTA_EXCEEDED",
        diagnostic: `The arms treaty fleet quota is ${String(rejection.quotaKg)} kg; ${String(rejection.usedKg)} kg is already committed and design ${design.designVersionId} adds ${String(rejection.addedKg)} kg`,
      };
  }
}
