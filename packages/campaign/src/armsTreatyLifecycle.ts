import type { ArmsTreatyRules } from "@bluewave/content-schema";
import type { ActiveTreaty, ArmsTreatyEndReason } from "./armsTreatyState.js";
import { classForHull, treatyTonnageKg, type TreatyDesignView } from "./armsTreaty.js";
import type { DiplomaticRelation, NationState, WarDeclaration } from "./state.js";

const BP = 10_000;
const KG_PER_TONNE = 1_000;
const UM_PER_MM = 1_000;

export interface TreatyCancellation {
  readonly nationId: string;
  readonly projectId: string;
  readonly designVersionId: string;
  readonly paidWork: number;
  readonly refund: number;
}

export interface TreatyRatificationPlan {
  readonly treaty: ActiveTreaty;
  readonly cancellations: readonly TreatyCancellation[];
}

export function monthIndex(month: string): number {
  const [year, mon] = month.split("-");
  return Number(year) * 12 + (Number(mon) - 1);
}

export function addTreatyMonths(month: string, months: number): string {
  const index = monthIndex(month) + months;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function yearOf(month: string): number {
  return Number(month.split("-")[0]);
}

export function conferenceEligible(
  rules: ArmsTreatyRules,
  month: string,
  relations: readonly DiplomaticRelation[],
  wars: readonly WarDeclaration[],
  prior: ActiveTreaty | undefined,
): boolean {
  if (yearOf(month) < rules.conference.firstYear) return false;
  if (prior !== undefined && (prior.status === "ACTIVE" || prior.endReason !== "EXPIRED")) {
    return false;
  }
  if (wars.some((war) => war.status === "ACTIVE")) return false;
  let highest = -1;
  for (const relation of relations) {
    if (relation.relation === "at_war") continue;
    if (relation.tension > highest) highest = relation.tension;
  }
  return highest >= rules.conference.tensionFloor;
}

function exceedsClass(treaty: ActiveTreaty, design: TreatyDesignView | undefined): boolean {
  if (design === undefined) return false;
  const entry = classForHull(treaty, design.hullType);
  if (entry === undefined) return false;
  return (
    design.normalizedDisplacementKg > entry.maxDisplacementKg ||
    design.mainGunsCaliber > entry.maxCaliberUm
  );
}

export function planRatification(
  rules: ArmsTreatyRules,
  month: string,
  nations: ReadonlyMap<string, NationState>,
  designs: ReadonlyMap<string, TreatyDesignView>,
): TreatyRatificationPlan {
  const signatories = [...nations.values()]
    .filter((nation) => nation.isPlayable || nation.isAI)
    .map((nation) => nation.id)
    .sort();
  const base: ActiveTreaty = {
    version: 1,
    status: "ACTIVE",
    signedMonth: month,
    expiresMonth: addTreatyMonths(month, rules.durationMonths),
    signatories,
    classes: rules.classes.map((entry) => ({
      id: entry.id,
      hullTypes: [...entry.hullTypes],
      maxDisplacementKg: entry.maxDisplacementTonnes * KG_PER_TONNE,
      maxCaliberUm: entry.maxCaliberMm * UM_PER_MM,
    })),
    quotasKg: {},
    cheating: {
      displacementBp: rules.cheating.displacementBp,
      forbiddenGovernments: [...rules.cheating.forbiddenGovernments],
      detectionBp: rules.cheating.detectionBp,
      scandalTension: rules.cheating.scandalTension,
      scandalPrestige: rules.cheating.scandalPrestige,
    },
    salvageBp: rules.salvageBp,
    covertDesignIds: [],
    exposedNationIds: [],
  };
  const cancellations: TreatyCancellation[] = [];
  const quotasKg: Record<string, number> = {};
  for (const nationId of signatories) {
    const nation = nations.get(nationId)!;
    const kept = nation.constructionProjects.filter((project) => {
      const target =
        project.type === "ship" &&
        project.projectType === "NEW_CONSTRUCTION" &&
        project.status !== "COMPLETED" &&
        project.status !== "CANCELLED";
      if (!target || !exceedsClass(base, designs.get(project.designVersionId))) return true;
      const paidWork = Number(project.paidWork);
      cancellations.push({
        nationId,
        projectId: project.id,
        designVersionId: project.designVersionId,
        paidWork,
        refund: Math.floor((paidWork * rules.salvageBp) / BP),
      });
      return false;
    });
    const tonnage = treatyTonnageKg(
      base,
      { fleets: nation.fleets, constructionProjects: kept },
      designs,
    );
    quotasKg[nationId] = Math.max(
      Math.floor((tonnage * rules.quota.headroomBp) / BP),
      rules.quota.floorTonnes * KG_PER_TONNE,
    );
  }
  return { treaty: { ...base, quotasKg }, cancellations };
}

export function endTreaty(
  treaty: ActiveTreaty,
  month: string,
  reason: ArmsTreatyEndReason,
): ActiveTreaty {
  return { ...treaty, status: "ENDED", endedMonth: month, endReason: reason };
}

export function treatyExpired(treaty: ActiveTreaty, month: string): boolean {
  return monthIndex(month) >= monthIndex(treaty.expiresMonth);
}

export function warBetweenSignatories(
  treaty: ActiveTreaty,
  wars: readonly WarDeclaration[],
): boolean {
  const signed = new Set(treaty.signatories);
  return wars.some(
    (war) =>
      war.status === "ACTIVE" &&
      war.attackerSideMembers.some((id) => signed.has(id)) &&
      war.defenderSideMembers.some((id) => signed.has(id)),
  );
}

export function covertNationIds(
  treaty: ActiveTreaty,
  designs: ReadonlyMap<string, { readonly nationId: string }>,
): string[] {
  const nations = new Set<string>();
  for (const id of treaty.covertDesignIds) {
    const design = designs.get(id);
    if (design !== undefined && !treaty.exposedNationIds.includes(design.nationId)) {
      nations.add(design.nationId);
    }
  }
  return [...nations].sort();
}
