import { describe, expect, it } from "vite-plus/test";
import { decodeFuelShortageRules } from "../src/index.js";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "PROVISIONAL fuel shortage coefficients",
};

function rules(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sectionVersion: 1,
    oilAccessNationIds: ["usa"],
    baseBp: 100,
    perWarMonthBp: 25,
    maxNationBp: 4000,
    blockadeMultiplierBp: 30_000,
    referenceDisplacementKg: 20_000_000,
    mixedShareBp: 10_000,
    provenance,
    ...overrides,
  };
}

describe("decodeFuelShortageRules", () => {
  it("accepts a complete section", () => {
    expect(decodeFuelShortageRules(rules()).ok).toBe(true);
  });

  it.each([
    "oilAccessNationIds",
    "baseBp",
    "perWarMonthBp",
    "maxNationBp",
    "blockadeMultiplierBp",
    "referenceDisplacementKg",
    "mixedShareBp",
    "provenance",
  ])("requires %s with no default", (key) => {
    const { [key]: _removed, ...partial } = rules();
    const decoded = decodeFuelShortageRules(partial);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) expect(decoded.field).toContain(key);
  });

  it("rejects an excess key", () => {
    expect(decodeFuelShortageRules(rules({ extra: 1 })).ok).toBe(false);
  });

  it.each([
    ["a share above 100 percent", { mixedShareBp: 10_001 }],
    ["a fractional base", { baseBp: 1.5 }],
    ["a blockade multiplier below one", { blockadeMultiplierBp: 9000 }],
    ["a zero reference displacement", { referenceDisplacementKg: 0 }],
    ["an unknown section version", { sectionVersion: 2 }],
  ])("rejects %s", (_name, override) => {
    expect(decodeFuelShortageRules(rules(override)).ok).toBe(false);
  });
});
