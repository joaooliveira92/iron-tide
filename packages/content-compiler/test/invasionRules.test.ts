import { ValidateStage } from "@bluewave/content-compiler";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";
import { invasionFromRulesets } from "../src/index.js";
import type { ParseOutput } from "../src/stages/parse.js";

const FIXTURE_INVASION = {
  sectionVersion: 1,
  routeDistanceUnit: "km",
  defaultRangeNm: 3000,
  modifiers: {
    amphibiousPerTechBp: 500,
    globalNavalPowerBp: 2500,
    surpriseAttackBp: 1500,
    surpriseAttackWindowMonths: 12,
    blockadeReductionBp: 3000,
  },
  homeAreaProtected: true,
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "Fixture-class value for tests only.",
  },
};

const ruleset = (id: string, invasion?: unknown): Record<string, unknown> => ({
  id,
  name: id,
  version: "1.0",
  ...(invasion === undefined ? {} : { invasion }),
});

function validate(rulesets: unknown[]): DiagnosticCollector {
  const input: ParseOutput = {
    manifest: { name: "test-pack", version: "0.1.0", type: "fixture", files: {} },
    collectionDocs: new Map<string, unknown[]>([["rulesets", rulesets]]),
    sourcePaths: new Map(),
    objectDocs: new Map(),
    objectSourcePaths: new Map(),
    contentDir: ".",
  };
  const collector = new DiagnosticCollector();
  new ValidateStage().run(input, new AbortController().signal, collector);
  return collector;
}

const codes = (c: DiagnosticCollector): string[] => c.all.map((d) => d.code as string);

describe("invasionFromRulesets", () => {
  it("is dormant when no ruleset carries the section", () => {
    expect(invasionFromRulesets([])).toBeUndefined();
    expect(invasionFromRulesets([ruleset("core")])).toBeUndefined();
  });

  it("returns the strictly decoded section", () => {
    expect(invasionFromRulesets([ruleset("core"), ruleset("inv", FIXTURE_INVASION)])).toEqual({
      ok: true,
      value: FIXTURE_INVASION,
    });
  });

  it("reports a section that does not decode, naming the field", () => {
    const decoded = invasionFromRulesets([ruleset("core", { sectionVersion: 1 })]);
    expect(decoded?.ok).toBe(false);
    if (decoded !== undefined && !decoded.ok) expect(decoded.field).toContain("routeDistanceUnit");
  });
});

describe("invasion ruleset section validation", () => {
  it("accepts a ruleset with no section and one with a complete section", () => {
    expect(codes(validate([ruleset("core")]))).not.toContain("INVASION_RULES_INVALID");
    expect(codes(validate([ruleset("core", FIXTURE_INVASION)]))).toEqual([]);
  });

  it("rejects an incomplete section naming the ruleset", () => {
    const collector = validate([ruleset("core", { ...FIXTURE_INVASION, modifiers: undefined })]);
    expect(codes(collector)).toContain("INVASION_RULES_INVALID");
    expect(collector.all.find((d) => d.code === "INVASION_RULES_INVALID")?.message).toContain(
      "core",
    );
  });

  it("rejects two rulesets that both carry the section", () => {
    const collector = validate([ruleset("a", FIXTURE_INVASION), ruleset("b", FIXTURE_INVASION)]);
    expect(codes(collector)).toContain("INVASION_RULES_AMBIGUOUS");
  });
});
