import { describe, expect, it } from "vite-plus/test";
import { decodeInvasionRules } from "../src/index.js";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "PROVISIONAL invasion range",
};

const modifiers = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  amphibiousPerTechBp: 500,
  globalNavalPowerBp: 2500,
  surpriseAttackBp: 1500,
  surpriseAttackWindowMonths: 12,
  blockadeReductionBp: 3000,
  ...patch,
});

function rules(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sectionVersion: 1,
    routeDistanceUnit: "km",
    defaultRangeNm: 3000,
    modifiers: modifiers(),
    homeAreaProtected: true,
    provenance,
    ...overrides,
  };
}

describe("decodeInvasionRules", () => {
  it("accepts a complete section and an optional per-nation range", () => {
    expect(decodeInvasionRules(rules()).ok).toBe(true);
    expect(decodeInvasionRules(rules({ nationRangeNm: { uk: 5000 } })).ok).toBe(true);
  });

  it.each(["routeDistanceUnit", "defaultRangeNm", "modifiers", "homeAreaProtected", "provenance"])(
    "requires %s with no default",
    (key) => {
      const { [key]: _removed, ...partial } = rules();
      const decoded = decodeInvasionRules(partial);
      expect(decoded.ok).toBe(false);
      if (!decoded.ok) expect(decoded.field).toContain(key);
    },
  );

  it.each([
    ["an excess key", { extra: 1 }],
    ["a non-km route unit", { routeDistanceUnit: "nm" }],
    ["a zero range", { defaultRangeNm: 0 }],
    ["a fractional range", { defaultRangeNm: 1.5 }],
    ["a negative nation range", { nationRangeNm: { uk: -1 } }],
    ["a modifier above 10000", { modifiers: modifiers({ blockadeReductionBp: 10_001 }) }],
    ["a zero surprise window", { modifiers: modifiers({ surpriseAttackWindowMonths: 0 }) }],
    ["an excess modifier key", { modifiers: modifiers({ extra: 1 }) }],
  ])("rejects %s", (_label, patch) => {
    expect(decodeInvasionRules(rules(patch)).ok).toBe(false);
  });
});
