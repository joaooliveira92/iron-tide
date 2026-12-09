import { SafeInt } from "@bluewave/contracts";
import { nationShortageBp, shipShortageBp, type FuelShortageRules } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";
import { explainFuelShortage } from "../src/fuel-shortage-explanations.js";

const rules: FuelShortageRules = {
  oilAccessNationIds: [],
  baseBp: 100,
  perWarMonthBp: 25,
  maxNationBp: 4000,
  blockadeMultiplierBp: 30_000,
  referenceDisplacementKg: 20_000_000,
  mixedShareBp: 5000,
};

const designs: Parameters<typeof explainFuelShortage>[0]["designs"] = [
  { shipId: "b", fuelType: "MIXED", normalizedDisplacementKg: SafeInt(10_000_000) },
  { shipId: "a", fuelType: "OIL", normalizedDisplacementKg: SafeInt(10_000_000) },
];

describe("explainFuelShortage", () => {
  it("reproduces the nation rate and each ship rate the engine uses", () => {
    for (const [warMonths, blockaded] of [
      [0, false],
      [12, false],
      [12, true],
      [400, true],
    ] as const) {
      const tree = explainFuelShortage({ rules, warMonths, blockaded, designs });
      const nationBp = nationShortageBp(rules, warMonths, blockaded);
      expect(tree.result).toBe(nationBp);
      const ships = (tree.children ?? []).filter((c) =>
        c.formulaId.startsWith("fuel_shortage.ship."),
      );
      expect(ships.map((s) => s.formulaId)).toEqual([
        "fuel_shortage.ship.a",
        "fuel_shortage.ship.b",
      ]);
      expect(ships.map((s) => s.result)).toEqual([
        shipShortageBp(rules, nationBp, designs[1]),
        shipShortageBp(rules, nationBp, designs[0]),
      ]);
    }
  });

  it("applies the blockade multiplier and the cap as separate stages", () => {
    const tree = explainFuelShortage({ rules, warMonths: 12, blockaded: true, designs: [] });
    const byId = new Map((tree.children ?? []).map((c) => [c.formulaId, c.result]));
    expect(byId.get("fuel_shortage.war_duration")).toBe(400);
    expect(byId.get("fuel_shortage.blockade")).toBe(1200);
    expect(byId.get("fuel_shortage.cap")).toBe(1200);
  });
});
