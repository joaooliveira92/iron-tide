import { describe, expect, it } from "vite-plus/test";
import {
  economyOutlook,
  researchCap,
  RESEARCH_SHARE_CAP_BP,
  type CampaignSnapshot,
  type NationState,
} from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import {
  baseGrowthFromRulesets,
  colonyIncomeFromRulesets,
  researchReturnsFromRulesets,
  unrestFromRulesets,
} from "@bluewave/content-compiler";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor, type MonthExecutorEngineOptions } from "@bluewave/phase-engine";
import { compileProductionCampaign } from "../src/production-pack.js";

const MONTHS = 6;

function okValue<T>(decoded: { ok: boolean; value?: T } | undefined, name: string): T {
  if (decoded === undefined || !decoded.ok || decoded.value === undefined)
    throw new Error(`production 1880 pack has no valid ${name} section`);
  return decoded.value;
}

function production() {
  const { state, bundle } = compileProductionCampaign();
  const options: MonthExecutorEngineOptions = {
    unrest: okValue(unrestFromRulesets(bundle.rulesets), "unrest"),
    baseGrowth: okValue(baseGrowthFromRulesets(bundle.rulesets), "baseGrowth"),
    colonyIncome: okValue(colonyIncomeFromRulesets(bundle.rulesets), "colonyIncome"),
    ...(researchReturnsFromRulesets(bundle.rulesets) === undefined
      ? {}
      : {
          researchReturns: okValue(researchReturnsFromRulesets(bundle.rulesets), "researchReturns"),
        }),
  };
  return { snapshot: state.snapshot, options };
}

function withUnrest(snapshot: CampaignSnapshot, unrest: number): CampaignSnapshot {
  const uk = snapshot.nations.get("uk");
  if (uk === undefined) throw new Error("production 1880 pack has no uk");
  const next: NationState = { ...uk, unrest };
  return { ...snapshot, nations: new Map(snapshot.nations).set("uk", next) };
}

function withMaxResearch(snapshot: CampaignSnapshot): CampaignSnapshot {
  const uk = snapshot.nations.get("uk");
  if (uk === undefined) throw new Error("production 1880 pack has no uk");
  const revenue = SafeInt.div(
    SafeInt.mul(uk.baseResources, uk.navalAppropriationRateBp ?? SafeInt(0)),
    SafeInt(120_000),
    "floor",
  );
  const budget = researchCap(revenue);
  const next: NationState = { ...uk, research: { ...uk.research, researchBudget: budget } };
  return { ...snapshot, nations: new Map(snapshot.nations).set("uk", next) };
}

interface Observed {
  readonly base: number;
  readonly unrest: number | undefined;
  readonly colonyIncome: readonly number[];
  readonly researchPaid: readonly number[];
  readonly researchClamped: number;
}

function run(from: CampaignSnapshot, options: MonthExecutorEngineOptions): Observed {
  const executor = new MonthExecutor();
  let snapshot = from;
  const colonyIncome: number[] = [];
  const researchPaid: number[] = [];
  let researchClamped = 0;
  for (let month = 1; month <= MONTHS; month += 1) {
    const collector = new DiagnosticCollector();
    const result = executor.execute(
      snapshot,
      [],
      `unrest-economy-1880-${month}`,
      collector,
      undefined,
      options,
    );
    if (!result.success) throw new Error(`month ${month} failed`);
    colonyIncome.push(
      result.financialLedger.all
        .filter((e) => e.nationId === "uk" && e.categoryId === "COLONY_INCOME")
        .reduce((sum, e) => sum + Number(e.credit), 0),
    );
    researchPaid.push(
      result.financialLedger.all
        .filter((e) => e.nationId === "uk" && e.categoryId === "RESEARCH_EXPENDITURE")
        .reduce((sum, e) => sum + Number(e.debit), 0),
    );
    researchClamped += collector.all.filter((d) => d.code === "RESEARCH_CLAMPED_TO_CAP").length;
    snapshot = {
      ...result.finalSnapshot,
      turnNumber: SafeInt(Number(snapshot.turnNumber) + 1),
    };
  }
  const uk = snapshot.nations.get("uk");
  return {
    base: Number(uk?.baseResources),
    unrest: uk?.unrest,
    colonyIncome,
    researchPaid,
    researchClamped,
  };
}

describe("1880 unrest drags growth, colony income and the research cap (#1016, #1106)", () => {
  const { snapshot, options } = production();
  const calm = run(withMaxResearch(withUnrest(snapshot, 0)), options);
  const unruly = run(withMaxResearch(withUnrest(snapshot, 8)), options);

  it("leaves the unrest ruleset economy block authored and the unrest meter above the drag start", () => {
    expect(options.unrest?.economy?.startLevel).toBe(3);
    expect(unruly.unrest ?? 0).toBeGreaterThan(options.unrest?.economy?.startLevel ?? 99);
    expect(calm.unrest ?? 0).toBeLessThanOrEqual(options.unrest?.economy?.startLevel ?? 0);
  });

  it("grows the economic base more slowly in sustained unrest", () => {
    const start = Number(snapshot.nations.get("uk")?.baseResources);
    expect(unruly.base).toBeGreaterThan(start);
    expect(unruly.base).toBeLessThan(calm.base);
  });

  it("books less colony income in sustained unrest and none is absent in the calm control", () => {
    const calmTotal = calm.colonyIncome.reduce((a, b) => a + b, 0);
    const unrulyTotal = unruly.colonyIncome.reduce((a, b) => a + b, 0);
    expect(calmTotal).toBeGreaterThan(0);
    expect(unrulyTotal).toBeGreaterThan(0);
    expect(unrulyTotal).toBeLessThan(calmTotal);
  });

  it("clamps a research budget at the old 12 percent cap only in unrest", () => {
    expect(calm.researchClamped).toBe(0);
    expect(unruly.researchClamped).toBeGreaterThan(0);
    const calmPaid = calm.researchPaid.reduce((a, b) => a + b, 0);
    const unrulyPaid = unruly.researchPaid.reduce((a, b) => a + b, 0);
    expect(unrulyPaid).toBeLessThan(calmPaid);
  });

  it("projects the same drag in the economy outlook as the month applies", () => {
    const plain = economyOutlook(withUnrest(snapshot, 0), "uk", {
      colonyIncome: options.colonyIncome,
      baseGrowth: options.baseGrowth,
      unrestEconomy: options.unrest?.economy,
    });
    const dragged = economyOutlook(withUnrest(snapshot, 8), "uk", {
      colonyIncome: options.colonyIncome,
      baseGrowth: options.baseGrowth,
      unrestEconomy: options.unrest?.economy,
    });
    expect(plain?.colonyIncome ?? 0).toBeGreaterThan(dragged?.colonyIncome ?? 0);
    expect(dragged?.researchCap ?? 0).toBeLessThan(plain?.researchCap ?? 0);
    expect(RESEARCH_SHARE_CAP_BP).toBe(1200);
  });
});
