import type { InvasionLaunchRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import { explainInvasionLaunch } from "../src/invasion-explanations.js";

const RULES: InvasionLaunchRules = {
  baseBp: 500,
  marginSlopeBp: 6000,
  amphibiousPerTechBp: 300,
  maxBp: 9000,
  hullWeightBp: {},
  defaultHullWeightBp: 5000,
};

const ids = (tree: { children?: readonly { formulaId: string }[] }) =>
  (tree.children ?? []).map((c) => c.formulaId);

describe("invasion launch explanation", () => {
  it("sums base, margin and amphibious terms to the stored probability", () => {
    const tree = explainInvasionLaunch(RULES, { marginBp: 2000, probabilityBp: 500 + 1200 + 600 });
    expect(Number(tree.result)).toBe(2300);
    expect(ids(tree)).toEqual([
      "invasion_launch.base",
      "invasion_launch.margin",
      "invasion_launch.amphibious",
    ]);
    expect(Number(tree.children?.[1]?.result)).toBe(1200);
    expect(Number(tree.children?.[2]?.result)).toBe(600);
  });

  it("shows the cap instead of the unknown tech term when clamped", () => {
    const tree = explainInvasionLaunch(RULES, { marginBp: 9000, probabilityBp: 9000 });
    expect(ids(tree)).toEqual([
      "invasion_launch.base",
      "invasion_launch.margin",
      "invasion_launch.cap",
    ]);
  });

  it("has no terms without a naval margin", () => {
    const tree = explainInvasionLaunch(RULES, { marginBp: 0, probabilityBp: 0 });
    expect(Number(tree.result)).toBe(0);
    expect(ids(tree)).toEqual([]);
  });
});
