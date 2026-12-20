import { SafeInt } from "@bluewave/contracts";
import { describe, expect, it } from "vite-plus/test";
import { colonyIncomeForNation } from "../src/colonyIncome.js";
import { researchCap } from "../src/economy.js";
import { stepBaseGrowth } from "../src/baseGrowth.js";
import { researchCapShareBpFor, unrestEconomyDrag } from "../src/unrestEconomy.js";

const rules = {
  startLevel: 3,
  growthDragBpPerLevel: 500,
  growthFloorBp: 3_000,
  colonyDragBpPerLevel: 800,
  colonyFloorBp: 2_000,
  researchCapDragBpPerLevel: 600,
  researchCapFloorBp: 4_000,
};

describe("unrest economy drag (#1016, decision #1106)", () => {
  it("is neutral at or below the start level and without rules", () => {
    expect(unrestEconomyDrag(rules, { unrest: 3 }).growthFactorBp).toBe(10_000);
    expect(unrestEconomyDrag(undefined, { unrest: 10 }).researchCapShareBp).toBe(1_200);
    expect(unrestEconomyDrag(rules, {}).levelsOver).toBe(0);
  });

  it("falls per level above the start level and stops at the floors", () => {
    const eight = unrestEconomyDrag(rules, { unrest: 8 });
    expect(eight.levelsOver).toBe(5);
    expect(eight.growthFactorBp).toBe(7_500);
    expect(eight.colonyFactorBp).toBe(6_000);
    expect(eight.researchCapShareBp).toBe(840);
    const ten = unrestEconomyDrag(rules, { unrest: 10 });
    expect(ten.growthFactorBp).toBe(6_500);
    expect(ten.colonyFactorBp).toBe(4_400);
    expect(
      unrestEconomyDrag({ ...rules, colonyFloorBp: 5_000 }, { unrest: 10 }).colonyFactorBp,
    ).toBe(5_000);
  });

  it("scales the base growth increment, the colony income and the research cap", () => {
    const base = SafeInt(1_200_000);
    const full = stepBaseGrowth(
      { nations: { uk: { annualGrowthBp: 400 } } },
      "uk",
      base,
      "1880-03",
    );
    const slow = stepBaseGrowth(
      { nations: { uk: { annualGrowthBp: 400 } } },
      "uk",
      base,
      "1880-03",
      7_500,
    );
    expect(Number(slow?.base) - 1_200_000).toBeLessThan(Number(full?.base) - 1_200_000);
    expect(Number(slow?.base)).toBeGreaterThan(1_200_000);

    const colonyRules = {
      baselineYear: 1880,
      startFactorBp: 10_000,
      slopeBpPerYear: 111,
      floorBp: 0,
    };
    const possessions = [{ id: "c", nationId: "uk", areaId: "a", colonyValueBp: SafeInt(100) }];
    const calm = colonyIncomeForNation(colonyRules, possessions, "uk", base, "1880-03");
    const unruly = colonyIncomeForNation(colonyRules, possessions, "uk", base, "1880-03", 6_000);
    expect(Number(unruly?.amount)).toBe(Math.floor((Number(calm?.amount) * 6_000) / 10_000));
    expect(unruly?.unrestFactorBp).toBe(6_000);

    const revenue = SafeInt(100_000);
    expect(Number(researchCap(revenue))).toBe(12_000);
    expect(Number(researchCap(revenue, researchCapShareBpFor(rules, { unrest: 8 })))).toBe(8_400);
  });
});
