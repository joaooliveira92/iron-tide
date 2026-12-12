import { SafeInt } from "@bluewave/contracts";
import type { FuelShortageRules } from "@bluewave/campaign";
import { explainFuelShortage } from "@bluewave/campaign-engine";
import { Result, Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { MonthlyReportsSchema } from "../shared/monthly-reports-schemas.js";
import { VALID_MONTHLY_REPORT } from "./monthlyReportFixtures.js";

const decodes = (extra: Record<string, unknown>): boolean =>
  Result.isSuccess(
    Schema.decodeUnknownResult(MonthlyReportsSchema, { onExcessProperty: "error" })({
      reports: [{ ...VALID_MONTHLY_REPORT, ...extra }],
    }),
  );

const rules: FuelShortageRules = {
  oilAccessNationIds: [],
  baseBp: 100,
  perWarMonthBp: 25,
  maxNationBp: 4000,
  blockadeMultiplierBp: 30_000,
  referenceDisplacementKg: 20_000_000,
  mixedShareBp: 5000,
};

const explanation = explainFuelShortage({
  rules,
  warMonths: 12,
  blockaded: false,
  designs: [{ shipId: "ship-a", fuelType: "OIL", normalizedDisplacementKg: SafeInt(10_000_000) }],
});

const row = {
  month: "1880-03",
  warMonths: 12,
  blockaded: false,
  nationBp: 400,
  affectedShips: [{ shipId: "ship-a", name: "HMS Alpha" }],
  cancelledMoveFleetIds: ["fleet-1"],
};

describe("MonthlyReportsSchema fuel shortage entry (#1216)", () => {
  it("still decodes a report stored before fuel shortage was reported", () => {
    expect(decodes({})).toBe(true);
  });

  it("accepts the additive entry with and without an explanation", () => {
    expect(decodes({ fuelShortage: row })).toBe(true);
    expect(decodes({ fuelShortage: { ...row, explanation } })).toBe(true);
  });

  it("rejects negative counts, empty ids and unknown fields", () => {
    expect(decodes({ fuelShortage: { ...row, warMonths: -1 } })).toBe(false);
    expect(decodes({ fuelShortage: { ...row, nationBp: -1 } })).toBe(false);
    expect(decodes({ fuelShortage: { ...row, affectedShips: [{ shipId: "", name: "x" }] } })).toBe(
      false,
    );
    expect(decodes({ fuelShortage: { ...row, cancelledMoveFleetIds: [""] } })).toBe(false);
    expect(decodes({ fuelShortage: { ...row, extra: 1 } })).toBe(false);
  });
});
