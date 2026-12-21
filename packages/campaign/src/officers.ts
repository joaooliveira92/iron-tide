import {
  CAMPAIGN_OFFICER_RANKS,
  CAMPAIGN_OFFICER_TRAITS,
  type CampaignOfficer,
} from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import type { DiagnosticCollector } from "@bluewave/diagnostics";

export interface Officer {
  id: string;
  name: string;
  rank: OfficerRank;
  skill: SafeInt;
  traits?: OfficerTrait[];
}

export type OfficerTrait = (typeof CAMPAIGN_OFFICER_TRAITS)[number];

export const OFFICER_RANKS = CAMPAIGN_OFFICER_RANKS;
export type OfficerRank = (typeof OFFICER_RANKS)[number];

export const OFFICER_ACCURACY_PER_SKILL_BP = 20;
export const OFFICER_NEUTRAL_SKILL = 50;
export const VACANT_COMMANDER_ACCURACY_BP = 9_000;

export function officerAccuracyBp(skill: number, traitAccuracyBp = 0): number {
  return 10_000 + (skill - OFFICER_NEUTRAL_SKILL) * OFFICER_ACCURACY_PER_SKILL_BP + traitAccuracyBp;
}

export function buildOfficerRoster(
  officersData: readonly CampaignOfficer[],
  nationId: string,
  collector: DiagnosticCollector,
): Officer[] | undefined {
  const roster = officersData
    .filter((officer) => officer.nationId === nationId)
    .map((officer) => ({
      id: officer.id,
      name: officer.name,
      rank: officer.rank,
      skill: SafeInt(officer.skill),
      ...(officer.traits === undefined || officer.traits.length === 0
        ? {}
        : { traits: [...officer.traits] }),
    }));
  if (roster.length === 0) {
    collector.addError(
      "OFFICERS_MISSING",
      `Nation '${nationId}' has no authored officers; author its roster in the pack's officers file`,
      { stage: "campaign-compile", entityId: nationId },
    );
    return undefined;
  }
  return roster;
}
