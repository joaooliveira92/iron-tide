import { monthIndex } from "./eventDraw.js";
import type { BlockadeState, CompiledDesignVersion, WarDeclaration } from "./state.js";

export const FUEL_SHORTAGE_BP = 10_000;
export const FUEL_SHORTAGE_REASON_CODE = "FUEL_SHORTAGE";

export interface FuelShortageRules {
  readonly oilAccessNationIds: readonly string[];
  readonly baseBp: number;
  readonly perWarMonthBp: number;
  readonly maxNationBp: number;
  readonly blockadeMultiplierBp: number;
  readonly referenceDisplacementKg: number;
  readonly mixedShareBp: number;
}

export function hasOilAccess(
  rules: Pick<FuelShortageRules, "oilAccessNationIds">,
  nationId: string,
) {
  return rules.oilAccessNationIds.includes(nationId);
}

export function warMonthsAtWar(
  wars: readonly Pick<
    WarDeclaration,
    "attackerSideMembers" | "defenderSideMembers" | "startDate" | "status"
  >[],
  nationId: string,
  campaignMonth: string,
): number | undefined {
  const now = monthIndex(campaignMonth);
  let longest: number | undefined;
  for (const war of wars) {
    if (war.status !== "ACTIVE") continue;
    if (!war.attackerSideMembers.includes(nationId) && !war.defenderSideMembers.includes(nationId))
      continue;
    const months = Math.max(0, now - monthIndex(war.startDate.slice(0, 7)));
    if (longest === undefined || months > longest) longest = months;
  }
  return longest;
}

export function isNationBlockaded(
  blockadeState: readonly Pick<BlockadeState, "blockadedNationId" | "establishedMonth">[],
  nationId: string,
  campaignMonth: string,
): boolean {
  const now = monthIndex(campaignMonth);
  return blockadeState.some(
    (b) => b.blockadedNationId === nationId && monthIndex(b.establishedMonth.slice(0, 7)) <= now,
  );
}

export function nationShortageBp(
  rules: FuelShortageRules,
  warMonths: number,
  blockaded: boolean,
): number {
  const grown = rules.baseBp + rules.perWarMonthBp * warMonths;
  const scaled = blockaded
    ? Math.floor((grown * rules.blockadeMultiplierBp) / FUEL_SHORTAGE_BP)
    : grown;
  return Math.min(rules.maxNationBp, scaled);
}

export function shipShortageBp(
  rules: FuelShortageRules,
  nationBp: number,
  design: Pick<CompiledDesignVersion, "fuelType" | "normalizedDisplacementKg"> | undefined,
): number {
  if (design === undefined || design.fuelType === undefined) return 0;
  const bySize = Math.min(
    FUEL_SHORTAGE_BP,
    Math.floor(
      (nationBp * Number(design.normalizedDisplacementKg)) / rules.referenceDisplacementKg,
    ),
  );
  return design.fuelType === "MIXED"
    ? Math.floor((bySize * rules.mixedShareBp) / FUEL_SHORTAGE_BP)
    : bySize;
}
