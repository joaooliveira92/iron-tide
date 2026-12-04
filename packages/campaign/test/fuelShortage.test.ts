import { describe, expect, it } from "vite-plus/test";
import {
  isNationBlockaded,
  nationShortageBp,
  shipShortageBp,
  warMonthsAtWar,
  type FuelShortageRules,
} from "../src/index.js";
import { SafeInt } from "@bluewave/contracts";

const RULES: FuelShortageRules = {
  oilAccessNationIds: ["USA"],
  baseBp: 100,
  perWarMonthBp: 25,
  maxNationBp: 4000,
  blockadeMultiplierBp: 30_000,
  referenceDisplacementKg: 20_000_000,
  mixedShareBp: 10_000,
};

const war = (startDate: string, status: "ACTIVE" | "ENDED" = "ACTIVE") => ({
  attackerSideMembers: ["FRA"],
  defenderSideMembers: ["GBR"],
  startDate,
  status,
});

describe("#1005: fuel shortage rule", () => {
  it("raises the nation chance with war months and blockade, up to the cap", () => {
    expect(nationShortageBp(RULES, 0, false)).toBe(100);
    expect(nationShortageBp(RULES, 12, false)).toBeGreaterThan(nationShortageBp(RULES, 0, false));
    expect(nationShortageBp(RULES, 12, true)).toBeGreaterThan(nationShortageBp(RULES, 12, false));
    expect(nationShortageBp(RULES, 1000, true)).toBe(4000);
  });

  it("scales a ship's chance with its displacement and caps it", () => {
    const small = shipShortageBp(RULES, 1000, {
      fuelType: "OIL",
      normalizedDisplacementKg: SafeInt(2_000_000),
    });
    const large = shipShortageBp(RULES, 1000, {
      fuelType: "OIL",
      normalizedDisplacementKg: SafeInt(20_000_000),
    });
    expect(small).toBe(100);
    expect(large).toBe(1000);
    expect(
      shipShortageBp(RULES, 4000, {
        fuelType: "OIL",
        normalizedDisplacementKg: SafeInt(900_000_000),
      }),
    ).toBe(10_000);
  });

  it("never exposes a coal ship and halves a mixed one at a half share", () => {
    const kg = SafeInt(20_000_000);
    expect(shipShortageBp(RULES, 4000, { normalizedDisplacementKg: kg })).toBe(0);
    expect(shipShortageBp(RULES, 4000, undefined)).toBe(0);
    expect(
      shipShortageBp({ ...RULES, mixedShareBp: 5000 }, 1000, {
        fuelType: "MIXED",
        normalizedDisplacementKg: kg,
      }),
    ).toBe(500);
  });

  it("counts war months from the longest active war and ignores ended ones", () => {
    expect(warMonthsAtWar([war("1880-01")], "GBR", "1880-07")).toBe(6);
    expect(warMonthsAtWar([war("1880-01"), war("1880-05")], "GBR", "1880-07")).toBe(6);
    expect(warMonthsAtWar([war("1880-01", "ENDED")], "GBR", "1880-07")).toBeUndefined();
    expect(warMonthsAtWar([war("1880-01")], "USA", "1880-07")).toBeUndefined();
  });

  it("detects a blockade only once established", () => {
    const blockades = [{ blockadedNationId: "GBR", establishedMonth: "1880-05" }];
    expect(isNationBlockaded(blockades, "GBR", "1880-04")).toBe(false);
    expect(isNationBlockaded(blockades, "GBR", "1880-05")).toBe(true);
    expect(isNationBlockaded(blockades, "FRA", "1880-05")).toBe(false);
  });
});
