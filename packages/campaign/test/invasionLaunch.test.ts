import type { InvasionLaunchRules, SurpriseAttackRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import {
  INVASION_RESULT_HISTORY,
  invasionLaunchProbabilityBp,
  invasionMarginBp,
  isInvasionSuccess,
  priorWarsBetween,
  surpriseAttackChanceBp,
  surpriseAttackEra,
  victoryLevelOf,
  weightedNavalStrength,
  withInvasionResult,
  type InvasionResult,
} from "../src/index.js";

const LAUNCH: InvasionLaunchRules = {
  baseBp: 500,
  marginSlopeBp: 6000,
  amphibiousPerTechBp: 300,
  maxBp: 9000,
  hullWeightBp: { battleship: 10_000, monitor: 4000 },
  defaultHullWeightBp: 5000,
};

const SURPRISE: SurpriseAttackRules = {
  baseChanceBp: 8000,
  repeatWarDiscountBp: 2500,
  eraEndYear: 1925,
  surprisedCrewBp: 6000,
  strikeHullTypes: ["destroyer"],
};

describe("invasion strength and launch curve", () => {
  const designs = new Map([
    ["bb", { hullType: "battleship" }],
    ["mon", { hullType: "monitor" }],
  ]);

  it("weights firepower by hull type and falls back to the default weight", () => {
    expect(
      weightedNavalStrength(LAUNCH, designs, [{ designVersionId: "bb", firepower: 10 as never }]),
    ).toBe(100_000);
    expect(
      weightedNavalStrength(LAUNCH, designs, [{ designVersionId: "mon", firepower: 10 as never }]),
    ).toBe(40_000);
    expect(
      weightedNavalStrength(LAUNCH, designs, [{ designVersionId: "??", firepower: 10 as never }]),
    ).toBe(50_000);
  });

  it("has no margin without superiority and a bounded one with it", () => {
    expect(invasionMarginBp(100, 100)).toBe(0);
    expect(invasionMarginBp(50, 100)).toBe(0);
    expect(invasionMarginBp(0, 0)).toBe(0);
    expect(invasionMarginBp(300, 100)).toBe(5000);
    expect(invasionMarginBp(100, 0)).toBe(10_000);
  });

  it("is zero without a margin and monotone in margin and amphibious research", () => {
    expect(invasionLaunchProbabilityBp(LAUNCH, 0, 5)).toBe(0);
    let previous = 0;
    for (let margin = 1; margin <= 10_000; margin += 97) {
      const p = invasionLaunchProbabilityBp(LAUNCH, margin, 0);
      expect(p).toBeGreaterThanOrEqual(previous);
      expect(p).toBeLessThanOrEqual(LAUNCH.maxBp);
      previous = p;
    }
    expect(invasionLaunchProbabilityBp(LAUNCH, 3000, 2)).toBeGreaterThan(
      invasionLaunchProbabilityBp(LAUNCH, 3000, 0),
    );
    expect(invasionLaunchProbabilityBp(LAUNCH, 10_000, 99)).toBe(LAUNCH.maxBp);
  });
});

describe("escort verdict", () => {
  it("succeeds only for an attacker major or decisive victory", () => {
    expect(victoryLevelOf(0.1, 0.25, 0.75)).toBe("minor");
    expect(victoryLevelOf(0.25, 0.25, 0.75)).toBe("major");
    expect(victoryLevelOf(0.9, 0.25, 0.75)).toBe("decisive");
    expect(isInvasionSuccess(true, "minor")).toBe(false);
    expect(isInvasionSuccess(true, "major")).toBe(true);
    expect(isInvasionSuccess(true, "decisive")).toBe(true);
    expect(isInvasionSuccess(false, "decisive")).toBe(false);
  });
});

describe("surprise attack chance", () => {
  const wars = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `old${String(i)}`,
      attackerId: i % 2 === 0 ? "A" : "B",
      defenderId: i % 2 === 0 ? "B" : "A",
      status: "ENDED" as const,
    }));

  it("applies the era boundary exactly at the end year", () => {
    expect(surpriseAttackEra(SURPRISE, "1924-12")).toBe(true);
    expect(surpriseAttackEra(SURPRISE, "1925-01")).toBe(false);
  });

  it("discounts per earlier ended war between the same pair only", () => {
    const history = [
      ...wars(2),
      { id: "x", attackerId: "A", defenderId: "C", status: "ENDED" as const },
      { id: "live", attackerId: "A", defenderId: "B", status: "ACTIVE" as const },
    ];
    expect(priorWarsBetween(history, "now", "A", "B")).toBe(2);
    expect(surpriseAttackChanceBp(SURPRISE, 0)).toBe(8000);
    expect(surpriseAttackChanceBp(SURPRISE, 2)).toBe(3000);
    expect(surpriseAttackChanceBp(SURPRISE, 9)).toBe(0);
  });
});

describe("invasion result log", () => {
  const entry = (month: string, outcome: InvasionResult["outcome"]): InvasionResult => ({
    warId: "w",
    invaderId: "A",
    defenderId: "B",
    areaId: "x",
    month,
    outcome,
    marginBp: 0,
    probabilityBp: 0,
  });

  it("replaces the entry of the same war, invader and month and stays ordered and bounded", () => {
    const one = withInvasionResult([], entry("1880-02", "LAUNCHED"));
    const two = withInvasionResult(one, entry("1880-02", "LANDED"));
    expect(two).toHaveLength(1);
    expect(two[0]?.outcome).toBe("LANDED");
    let log: InvasionResult[] = [];
    for (let i = 0; i < INVASION_RESULT_HISTORY + 5; i += 1)
      log = withInvasionResult(log, entry(`19${String(10 + i)}-01`, "NOT_LAUNCHED"));
    expect(log).toHaveLength(INVASION_RESULT_HISTORY);
    expect(log[log.length - 1]?.month).toBe(`19${String(10 + INVASION_RESULT_HISTORY + 4)}-01`);
  });
});
