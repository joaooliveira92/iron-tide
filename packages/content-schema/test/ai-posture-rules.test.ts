import { describe, expect, it } from "vite-plus/test";
import { NATION_TRAIT_IDS, decodeAiPostureRules } from "../src/index.js";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "PROVISIONAL AI posture",
};

function rules(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sectionVersion: 1,
    rivalTensionFloor: 5,
    rivalResearchFields: ["GUNNERY", "TORPEDOES"],
    traitResearchFields: { cautious: ["DAMAGE_CONTROL"] },
    shipPreferringTraits: ["global_naval_power"],
    provenance,
    ...overrides,
  };
}

describe("decodeAiPostureRules", () => {
  it("accepts a complete section", () => {
    expect(decodeAiPostureRules(rules()).ok).toBe(true);
  });

  it.each(["rivalTensionFloor", "rivalResearchFields", "traitResearchFields", "provenance"])(
    "rejects a missing %s",
    (field) => {
      const input = rules();
      delete input[field];
      const decoded = decodeAiPostureRules(input);
      expect(decoded.ok).toBe(false);
      if (!decoded.ok) expect(decoded.field).toBe(field);
    },
  );

  it.each([0, 11, 2.5])("rejects tension floor %s", (floor) => {
    expect(decodeAiPostureRules(rules({ rivalTensionFloor: floor })).ok).toBe(false);
  });

  it("rejects an unknown research field", () => {
    expect(decodeAiPostureRules(rules({ rivalResearchFields: ["NOPE"] })).ok).toBe(false);
    expect(decodeAiPostureRules(rules({ traitResearchFields: { cautious: ["NOPE"] } })).ok).toBe(
      false,
    );
  });

  it("rejects an unknown trait", () => {
    expect(decodeAiPostureRules(rules({ traitResearchFields: { bogus: ["GUNNERY"] } })).ok).toBe(
      false,
    );
    expect(decodeAiPostureRules(rules({ shipPreferringTraits: ["bogus"] })).ok).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(decodeAiPostureRules(rules({ extra: 1 })).ok).toBe(false);
  });
});

describe("traitResearchFields keys", () => {
  it.each([...NATION_TRAIT_IDS])("accepts trait %s", (trait) => {
    expect(decodeAiPostureRules(rules({ traitResearchFields: { [trait]: ["GUNNERY"] } })).ok).toBe(
      true,
    );
  });

  it("rejects a key that is not a nation trait", () => {
    expect(decodeAiPostureRules(rules({ traitResearchFields: { not_a_trait: [] } })).ok).toBe(
      false,
    );
  });
});
