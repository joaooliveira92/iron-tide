import { RESEARCH_SHARE_CAP_BP } from "./economy.js";
import { unrestOf, type UnrestEconomyRules } from "./unrest.js";
import type { NationState } from "./state.js";

const BP = 10_000;

export type UnrestEconomyChannel = "growth" | "colony" | "researchCap";

export interface UnrestEconomyDrag {
  readonly unrest: number;
  readonly levelsOver: number;
  readonly growthFactorBp: number;
  readonly colonyFactorBp: number;
  readonly researchCapFactorBp: number;
  readonly researchCapShareBp: number;
}

function factorBp(levelsOver: number, perLevelBp: number, floorBp: number): number {
  const factor = BP - levelsOver * perLevelBp;
  return factor > floorBp ? factor : floorBp;
}

export function unrestEconomyDrag(
  rules: UnrestEconomyRules | undefined,
  nation: Pick<NationState, "unrest">,
): UnrestEconomyDrag {
  const unrest = unrestOf(nation);
  const levelsOver = rules === undefined ? 0 : Math.max(0, unrest - rules.startLevel);
  const growthFactorBp =
    rules === undefined
      ? BP
      : factorBp(levelsOver, rules.growthDragBpPerLevel, rules.growthFloorBp);
  const colonyFactorBp =
    rules === undefined
      ? BP
      : factorBp(levelsOver, rules.colonyDragBpPerLevel, rules.colonyFloorBp);
  const researchCapFactorBp =
    rules === undefined
      ? BP
      : factorBp(levelsOver, rules.researchCapDragBpPerLevel, rules.researchCapFloorBp);
  return {
    unrest,
    levelsOver,
    growthFactorBp,
    colonyFactorBp,
    researchCapFactorBp,
    researchCapShareBp: Math.floor((RESEARCH_SHARE_CAP_BP * researchCapFactorBp) / BP),
  };
}

export function researchCapShareBpFor(
  rules: UnrestEconomyRules | undefined,
  nation: Pick<NationState, "unrest">,
): number {
  return unrestEconomyDrag(rules, nation).researchCapShareBp;
}
