import type { ActiveTreaty, ArmsTreatyClass, TreatyRejection } from "./armsTreatyState.js";
import {
  TreatyCaliberExceeded,
  TreatyDisplacementExceeded,
  TreatyQuotaExceeded,
} from "./armsTreatyState.js";
import type { FleetState, NationState } from "./state.js";

const BP = 10_000;

export interface TreatyDesignView {
  readonly designVersionId: string;
  readonly hullType: string;
  readonly normalizedDisplacementKg: number;
  readonly mainGunsCaliber: number;
}

export type TreatyOrderVerdict =
  | { readonly ok: true; readonly covert: boolean }
  | { readonly ok: false; readonly rejection: TreatyRejection };

export function activeTreatyOf(
  politics: { readonly activeTreaty?: ActiveTreaty } | undefined,
): ActiveTreaty | undefined {
  const treaty = politics?.activeTreaty;
  return treaty !== undefined && treaty.status === "ACTIVE" ? treaty : undefined;
}

export function classForHull(
  treaty: Pick<ActiveTreaty, "classes">,
  hullType: string,
): ArmsTreatyClass | undefined {
  return treaty.classes.find((entry) => entry.hullTypes.includes(hullType));
}

export function cheatAllowanceKg(limitKg: number, displacementBp: number): number {
  return limitKg + Math.floor((limitKg * displacementBp) / BP);
}

export function mayCheat(treaty: ActiveTreaty, nationId: string, governmentType?: string): boolean {
  if (governmentType === undefined) return false;
  if (treaty.exposedNationIds.includes(nationId)) return false;
  return !treaty.cheating.forbiddenGovernments.includes(governmentType);
}

export function treatyTonnageKg(
  treaty: Pick<ActiveTreaty, "classes">,
  nation: Pick<NationState, "fleets" | "constructionProjects">,
  designs: ReadonlyMap<string, TreatyDesignView>,
): number {
  let total = 0;
  const count = (designVersionId: string): void => {
    const design = designs.get(designVersionId);
    if (design === undefined || classForHull(treaty, design.hullType) === undefined) return;
    total += design.normalizedDisplacementKg;
  };
  for (const fleet of nation.fleets as readonly FleetState[]) {
    for (const ship of fleet.ships) if (!ship.isUnderConstruction) count(ship.designVersionId);
  }
  for (const project of nation.constructionProjects) {
    if (project.type !== "ship" || project.projectType !== "NEW_CONSTRUCTION") continue;
    if (project.status === "COMPLETED" || project.status === "CANCELLED") continue;
    count(project.designVersionId);
  }
  return total;
}

export function checkOrderAgainstTreaty(
  treaty: ActiveTreaty,
  nation: Pick<NationState, "id" | "governmentType" | "fleets" | "constructionProjects">,
  design: TreatyDesignView,
  designs: ReadonlyMap<string, TreatyDesignView>,
): TreatyOrderVerdict {
  const entry = classForHull(treaty, design.hullType);
  if (entry === undefined) return { ok: true, covert: false };
  if (design.mainGunsCaliber > entry.maxCaliberUm) {
    return {
      ok: false,
      rejection: new TreatyCaliberExceeded({
        classId: entry.id,
        caliberUm: design.mainGunsCaliber,
        limitUm: entry.maxCaliberUm,
      }),
    };
  }
  const over = design.normalizedDisplacementKg > entry.maxDisplacementKg;
  if (over) {
    const allowance = cheatAllowanceKg(entry.maxDisplacementKg, treaty.cheating.displacementBp);
    if (
      !mayCheat(treaty, nation.id, nation.governmentType) ||
      design.normalizedDisplacementKg > allowance
    ) {
      return {
        ok: false,
        rejection: new TreatyDisplacementExceeded({
          classId: entry.id,
          displacementKg: design.normalizedDisplacementKg,
          limitKg: entry.maxDisplacementKg,
        }),
      };
    }
  }
  const quota = treaty.quotasKg[nation.id];
  if (quota !== undefined) {
    const used = treatyTonnageKg(treaty, nation, designs);
    if (used + design.normalizedDisplacementKg > quota) {
      return {
        ok: false,
        rejection: new TreatyQuotaExceeded({
          nationId: nation.id,
          usedKg: used,
          addedKg: design.normalizedDisplacementKg,
          quotaKg: quota,
        }),
      };
    }
  }
  return { ok: true, covert: over };
}
