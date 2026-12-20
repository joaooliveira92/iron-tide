import { describe, expect, it } from "vite-plus/test";
import { SafeInt } from "@bluewave/contracts";
import { armsTreatyFromRulesets } from "@bluewave/content-compiler";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor } from "@bluewave/phase-engine";
import { compileProductionCampaign } from "../src/production-pack.js";

function production() {
  const { state, bundle } = compileProductionCampaign();
  const decoded = armsTreatyFromRulesets(bundle.rulesets);
  if (decoded === undefined || !decoded.ok)
    throw new Error("production 1880 pack has no valid armsTreaty section");
  return { snapshot: state.snapshot, rules: decoded.value };
}

describe("#398: arms treaty on the compiled 1880 campaign", () => {
  it("authors every treaty-class hull type that a production design uses", () => {
    const { snapshot, rules } = production();
    const capped = new Set(rules.classes.flatMap((entry) => [...entry.hullTypes]));
    const designHulls = new Set([...snapshot.designs.values()].map((d) => d.hullType));
    for (const hull of ["battleship", "central_battery_ship", "ironclad_turret_ship"]) {
      if (designHulls.has(hull)) expect(capped.has(hull)).toBe(true);
    }
  });

  it("is dormant in 1880 and ratifies in 1906 when the conference chance is certain", () => {
    const { snapshot, rules } = production();
    const run = (startYear: number, certain: boolean) =>
      new MonthExecutor().execute(
        { ...snapshot, startYear, startMonth: 1, turnNumber: SafeInt(1) },
        [],
        "arms-treaty-1880",
        new DiagnosticCollector(),
        undefined,
        {
          armsTreaty: certain
            ? { ...rules, conference: { ...rules.conference, chanceBp: 10_000 } }
            : rules,
        },
      );

    const early = run(1880, true);
    expect(early.finalSnapshot.politics.activeTreaty).toBeUndefined();
    expect(early.randomLedger.all.some((d) => d.streamId.startsWith("arms_treaty"))).toBe(false);

    const late = run(1906, true);
    const treaty = late.finalSnapshot.politics.activeTreaty;
    expect(treaty?.status).toBe("ACTIVE");
    expect(treaty?.signatories.length).toBeGreaterThan(2);
    expect(treaty?.quotasKg["uk"]).toBeGreaterThan(0);
    expect(late.eventLedger.all.some((e) => e.body.kind === "TreatyRatified")).toBe(true);
  });
});
