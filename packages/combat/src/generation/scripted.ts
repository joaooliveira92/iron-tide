import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import { SURPRISE_ATTACK_ENGAGEMENT, type BattleEngagementKind } from "./eligibility.js";
import { getMission } from "./mission.js";
import type { BattleMissionOpportunity } from "./opportunity.js";

export const OPPORTUNITY_INVASION_V1 = "opportunity_invasion_v1" as const;
export const OPPORTUNITY_SURPRISE_V1 = "opportunity_surprise_v1" as const;
export const SURPRISE_OPPORTUNITY_PRIORITY = 0 as const;

export interface ScriptedEngagement {
  readonly missionType: "INVASION" | "FLEET_BATTLE";
  readonly engagementKind: BattleEngagementKind;
  readonly warId: string;
  readonly areaId: string;
  readonly attackerNationId: string;
  readonly defenderNationId: string;
  readonly attackerShipIds: readonly string[];
  readonly defenderShipIds: readonly string[];
  readonly surprisedCrewBp?: number;
}

export function isSurpriseEngagement(
  scripted: Pick<ScriptedEngagement, "engagementKind"> | undefined,
): boolean {
  return scripted?.engagementKind === SURPRISE_ATTACK_ENGAGEMENT;
}

export function scriptedBattleTag(scripted: ScriptedEngagement | undefined): string {
  return scripted === undefined ? "" : isSurpriseEngagement(scripted) ? "surprise_" : "";
}

export function scriptedOpportunities(
  engagements: readonly ScriptedEngagement[],
  campaignMonth: string,
): BattleMissionOpportunity[] {
  return engagements.map((scripted) => {
    const def = getMission(scripted.missionType);
    const surprise = isSurpriseEngagement(scripted);
    const opportunity: BattleMissionOpportunity = {
      opportunityId: `opp_${scripted.warId}_${scripted.areaId}_${surprise ? "surprise_" : ""}${scripted.missionType.toLowerCase()}_${campaignMonth}`,
      warId: scripted.warId,
      areaId: scripted.areaId,
      missionType: scripted.missionType,
      missionPriority: surprise ? SURPRISE_OPPORTUNITY_PRIORITY : def.priority,
      creatingCommandId: surprise ? "campaign_state_surprise" : "campaign_state_invasion",
      attackerCandidateNationId: scripted.attackerNationId,
      defenderCandidateNationId: scripted.defenderNationId,
      objectiveIds: [],
      earliestResolutionPhaseId: "battle_generation",
      latestResolutionPhaseId: "battle_resolution",
      eligibilityPredicateId: surprise ? OPPORTUNITY_SURPRISE_V1 : OPPORTUNITY_INVASION_V1,
      acceptanceClass: surprise ? "OPERATIONALLY_UNAVOIDABLE" : def.acceptanceClass,
      declineConsequencePolicyId: surprise
        ? "unavoidable_decline_v1"
        : def.declineConsequencePolicyId,
      status: "CANDIDATE",
      inputStateHash: sha256Hex(
        canonicalSerialize({
          warId: scripted.warId,
          areaId: scripted.areaId,
          month: campaignMonth,
          missionType: scripted.missionType,
          engagementKind: scripted.engagementKind,
        }),
      ),
      opportunityHash: "",
      scripted,
    };
    opportunity.opportunityHash = sha256Hex(canonicalSerialize(opportunity));
    return opportunity;
  });
}

export function scriptedShipIds(engagements: readonly ScriptedEngagement[]): ReadonlySet<string> {
  return new Set(engagements.flatMap((e) => [...e.attackerShipIds, ...e.defenderShipIds]));
}

export function namedScriptedShipIds(
  opportunity: { scripted?: ScriptedEngagement | undefined },
  nationId: string,
): readonly string[] | undefined {
  const scripted = opportunity.scripted;
  if (scripted === undefined) return undefined;
  if (nationId === scripted.attackerNationId) return scripted.attackerShipIds;
  if (nationId === scripted.defenderNationId) return scripted.defenderShipIds;
  return [];
}
