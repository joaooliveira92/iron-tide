import { describe, expect, it } from "vite-plus/test";
import { decodeWarDeclarationRules } from "../src/index.js";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "PROVISIONAL war declaration",
};

function rules(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sectionVersion: 1,
    tensionThreshold: 8,
    minimumNavalStrengthRatioBp: 5_000,
    provenance,
    ...overrides,
  };
}

describe("decodeWarDeclarationRules", () => {
  it("accepts a section without trait modifiers", () => {
    expect(decodeWarDeclarationRules(rules()).ok).toBe(true);
  });

  it("accepts per-trait offsets", () => {
    const decoded = decodeWarDeclarationRules(
      rules({
        traitModifiers: {
          surprise_attack: {
            tensionThresholdOffset: -1,
            minimumNavalStrengthRatioOffsetBp: -1_000,
          },
          cautious: { tensionThresholdOffset: 1 },
        },
      }),
    );
    expect(decoded.ok).toBe(true);
  });

  it("rejects an unknown trait", () => {
    const decoded = decodeWarDeclarationRules(
      rules({ traitModifiers: { berserker: { tensionThresholdOffset: 1 } } }),
    );
    expect(decoded.ok).toBe(false);
  });

  it.each([10, -10, 1.5])("rejects tension offset %s", (offset) => {
    const decoded = decodeWarDeclarationRules(
      rules({ traitModifiers: { cautious: { tensionThresholdOffset: offset } } }),
    );
    expect(decoded.ok).toBe(false);
  });

  it("rejects an unknown offset field", () => {
    const decoded = decodeWarDeclarationRules(
      rules({ traitModifiers: { cautious: { bogus: 1 } } }),
    );
    expect(decoded.ok).toBe(false);
  });
});
