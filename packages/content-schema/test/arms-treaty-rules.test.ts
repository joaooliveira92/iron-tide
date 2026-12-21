import { describe, expect, it } from "vite-plus/test";
import { decodeArmsTreatyRules } from "../src/index.js";

const base = {
  sectionVersion: 1,
  conference: { firstYear: 1906, tensionFloor: 3, chanceBp: 150 },
  durationMonths: 120,
  classes: [
    {
      id: "capital",
      hullTypes: ["battleship", "dreadnought"],
      maxDisplacementTonnes: 35_000,
      maxCaliberMm: 406,
    },
    {
      id: "heavy_cruiser",
      hullTypes: ["heavy_cruiser"],
      maxDisplacementTonnes: 10_000,
      maxCaliberMm: 203,
    },
  ],
  quota: { headroomBp: 11_000, floorTonnes: 70_000 },
  salvageBp: 5_000,
  cheating: {
    displacementBp: 1_000,
    forbiddenGovernments: ["liberal_democracy"],
    detectionBp: 600,
    scandalTension: 3,
    scandalPrestige: 2,
  },
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [{ title: "Rule the Waves 3 manual", page: "65-66" }],
    note: "PROVISIONAL test fixture",
  },
};

describe("arms treaty rules", () => {
  it("decodes a complete section", () => {
    expect(decodeArmsTreatyRules(base).ok).toBe(true);
  });

  it("rejects a hull type listed in two classes", () => {
    const dup = {
      ...base,
      classes: [base.classes[0], { ...base.classes[1], hullTypes: ["battleship"] }],
    };
    const decoded = decodeArmsTreatyRules(dup);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) expect(decoded.message).toContain("more than one class");
  });

  it("rejects a non-integer, an excess key and a quota below 100 percent", () => {
    expect(decodeArmsTreatyRules({ ...base, durationMonths: 12.5 }).ok).toBe(false);
    expect(decodeArmsTreatyRules({ ...base, extra: 1 }).ok).toBe(false);
    const low = decodeArmsTreatyRules({ ...base, quota: { headroomBp: 9_000, floorTonnes: 0 } });
    expect(low.ok).toBe(false);
    if (!low.ok) expect(low.field).toBe("quota.headroomBp");
  });
});
