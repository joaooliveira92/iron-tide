import {
  CAMPAIGN_OFFICER_RANKS,
  type FleetOfficerRules,
  type OfficerTraitModifiers,
} from "@bluewave/content-schema";
import type { CanonicalShipType } from "./division.js";
import type { OfficerRank } from "./officers.js";

export const OFFICER_RANK_INELIGIBLE = "OFFICER_RANK_INELIGIBLE" as const;
export const OFFICER_COMMAND_NOT_APPLICABLE = "OFFICER_COMMAND_NOT_APPLICABLE" as const;

export interface OfficerAssignmentRequest {
  readonly officerId: string;
  readonly rank: OfficerRank;
  readonly divisionId: string;
  readonly flagshipType: CanonicalShipType;
  readonly shipCount: number;
}

export type OfficerAssignmentRefusal =
  | {
      readonly _tag: "OfficerRankInsufficient";
      readonly code: typeof OFFICER_RANK_INELIGIBLE;
      readonly officerId: string;
      readonly divisionId: string;
      readonly rank: OfficerRank;
      readonly requiredRank: OfficerRank;
      readonly message: string;
    }
  | {
      readonly _tag: "CommanderNotApplicable";
      readonly code: typeof OFFICER_COMMAND_NOT_APPLICABLE;
      readonly officerId: string;
      readonly divisionId: string;
      readonly shipType: CanonicalShipType;
      readonly message: string;
    };

function rankIndex(rank: OfficerRank): number {
  return CAMPAIGN_OFFICER_RANKS.indexOf(rank);
}

export function requiredOfficerRank(
  rules: FleetOfficerRules,
  flagshipType: CanonicalShipType,
  shipCount: number,
): OfficerRank {
  let required: OfficerRank = rules.defaultMinimumRank;
  for (const rule of rules.rankRules) {
    if (
      rule.shipTypes.includes(flagshipType) &&
      shipCount >= rule.minimumDivisionShips &&
      rankIndex(rule.minimumRank) > rankIndex(required)
    ) {
      required = rule.minimumRank;
    }
  }
  return required;
}

export function officerAssignmentRefusal(
  rules: FleetOfficerRules,
  request: OfficerAssignmentRequest,
): OfficerAssignmentRefusal | undefined {
  if (request.shipCount <= 1 && rules.commanderlessSingleShipTypes.includes(request.flagshipType)) {
    return {
      _tag: "CommanderNotApplicable",
      code: OFFICER_COMMAND_NOT_APPLICABLE,
      officerId: request.officerId,
      divisionId: request.divisionId,
      shipType: request.flagshipType,
      message: `Division ${request.divisionId} is a single ${request.flagshipType}; individual ${request.flagshipType} have no commanding officer`,
    };
  }
  const requiredRank = requiredOfficerRank(rules, request.flagshipType, request.shipCount);
  if (rankIndex(request.rank) < rankIndex(requiredRank)) {
    return {
      _tag: "OfficerRankInsufficient",
      code: OFFICER_RANK_INELIGIBLE,
      officerId: request.officerId,
      divisionId: request.divisionId,
      rank: request.rank,
      requiredRank,
      message: `Officer ${request.officerId} is ${request.rank}; division ${request.divisionId} needs ${requiredRank} or above`,
    };
  }
  return undefined;
}

export function officerTraitModifiers(
  traits: readonly (keyof FleetOfficerRules["traitModifiers"])[] | undefined,
  rules: FleetOfficerRules,
): OfficerTraitModifiers {
  const total = { accuracyBp: 0, rateOfFireBp: 0, misunderstoodOrderBp: 0 };
  for (const trait of traits ?? []) {
    const modifier = rules.traitModifiers[trait];
    total.accuracyBp += modifier.accuracyBp;
    total.rateOfFireBp += modifier.rateOfFireBp;
    total.misunderstoodOrderBp += modifier.misunderstoodOrderBp;
  }
  return total;
}
