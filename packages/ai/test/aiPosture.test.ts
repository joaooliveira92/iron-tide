import { describe, expect, it } from "vite-plus/test";
import { MAX_HIGH_PRIORITY_FIELDS } from "@bluewave/content-schema";
import { POSTURE_RULES } from "./postureRules";
import {
  applyResearchFocus,
  explainBudgetChoice,
  explainResearchChoice,
  prefersShipProjects,
  researchFocusFields,
  rivalOf,
} from "../src/aiPosture";

const RULES = POSTURE_RULES;
const FLOOR = RULES.rivalTensionFloor;

function politics(
  relations: Array<{
    nationA: string;
    nationB: string;
    relation?: string;
    tension?: number;
    nap?: boolean;
  }>,
) {
  return {
    politics: {
      relations: relations.map((r) => ({ relation: "neutral", tension: 0, nap: false, ...r })),
      shells: {},
    },
  } as never;
}

describe("rivalOf", () => {
  it("picks the highest-tension counterpart at or above the floor", () => {
    const snap = politics([
      { nationA: "a", nationB: "b", tension: FLOOR },
      { nationA: "c", nationB: "a", tension: FLOOR + 2 },
    ]);
    expect(rivalOf(snap, "a", RULES)).toBe("c");
  });

  it("reads the floor from the rules", () => {
    const snap = politics([{ nationA: "a", nationB: "b", tension: 6 }]);
    expect(rivalOf(snap, "a", { rivalTensionFloor: 6 })).toBe("b");
    expect(rivalOf(snap, "a", { rivalTensionFloor: 7 })).toBeUndefined();
  });

  it("finds no rival without rules", () => {
    const snap = politics([{ nationA: "a", nationB: "b", relation: "at_war" }]);
    expect(rivalOf(snap, "a", undefined)).toBeUndefined();
  });

  it("ignores calm, allied and pact relations", () => {
    const snap = politics([
      { nationA: "a", nationB: "b", tension: FLOOR - 1 },
      { nationA: "a", nationB: "c", tension: 9, relation: "allied" },
      { nationA: "a", nationB: "d", tension: 9, nap: true },
    ]);
    expect(rivalOf(snap, "a", RULES)).toBeUndefined();
  });

  it("treats a live war as the strongest rivalry and breaks ties by id", () => {
    const snap = politics([
      { nationA: "a", nationB: "z", tension: 9 },
      { nationA: "a", nationB: "m", relation: "at_war" },
      { nationA: "a", nationB: "k", relation: "at_war" },
    ]);
    expect(rivalOf(snap, "a", RULES)).toBe("k");
  });

  it("tolerates a snapshot without politics", () => {
    expect(rivalOf({} as never, "a", RULES)).toBeUndefined();
  });
});

describe("research focus", () => {
  it("is empty without traits or rival", () => {
    expect(researchFocusFields([], false, RULES)).toEqual([]);
  });

  it("is empty without rules", () => {
    expect(researchFocusFields(["kamikaze"], true, undefined)).toEqual([]);
  });

  it("adds the authored rival fields against a rival, in canonical order", () => {
    expect(researchFocusFields([], true, RULES)).toEqual(["GUNNERY", "FIRE_CONTROL", "TORPEDOES"]);
    expect(researchFocusFields([], true, { ...RULES, rivalResearchFields: ["MACHINERY"] })).toEqual(
      ["MACHINERY"],
    );
  });

  it("merges trait fields without duplicates", () => {
    expect(researchFocusFields(["kamikaze", "technology_leader"], true, RULES)).toEqual([
      "GUNNERY",
      "FIRE_CONTROL",
      "TORPEDOES",
      "RADAR_AND_ELECTRONICS",
    ]);
  });

  it("keeps the random choice when there is no focus", () => {
    const high = new Set(["MACHINERY"]);
    expect(applyResearchFocus(high, [])).toBe(high);
  });

  it("makes focus fields high and fills remaining slots from the random choice", () => {
    const result = applyResearchFocus(new Set(["MACHINERY", "AVIATION"]), ["GUNNERY"]);
    expect([...result].sort()).toEqual(["AVIATION", "GUNNERY", "MACHINERY"]);
  });

  it("never exceeds the high-priority cap", () => {
    const focus = [
      "HULL_CONSTRUCTION",
      "MACHINERY",
      "SHIP_DESIGN",
      "GUNNERY",
      "FIRE_CONTROL",
      "TORPEDOES",
    ];
    const result = applyResearchFocus(new Set(["AVIATION"]), focus);
    expect(result.size).toBe(MAX_HIGH_PRIORITY_FIELDS);
    expect(result.has("AVIATION")).toBe(false);
  });
});

describe("prefersShipProjects", () => {
  it("holds for a rival or an authored shipbuilding trait only", () => {
    expect(prefersShipProjects([], false, RULES)).toBe(false);
    expect(prefersShipProjects([], true, RULES)).toBe(true);
    expect(prefersShipProjects(["global_naval_power"], false, RULES)).toBe(true);
    expect(prefersShipProjects(["cautious"], false, RULES)).toBe(false);
    expect(prefersShipProjects(["global_naval_power"], false, undefined)).toBe(false);
  });
});

describe("explanation trees", () => {
  it("records the budget inputs and result", () => {
    const tree = explainBudgetChoice({
      nationId: "usa",
      rivalId: "ger",
      rivalTensionFloor: 5,
      shipTraits: ["global_naval_power"],
      legalProjects: 3,
      candidateProjects: 1,
      projectId: "b-ship",
      amount: 12,
    });
    expect(tree.formulaId).toBe("ai.budget_choice");
    expect(tree.inputs).toMatchObject({
      rivalId: "ger",
      projectId: "b-ship",
      rivalTensionFloor: 5,
    });
    expect(tree.intermediate).toEqual({ legalProjects: 3, candidateProjects: 1 });
    expect(tree.result).toBe(12);
    expect(tree.source).toEqual({ kind: "ruleset", ref: "aiPosture" });
  });

  it("records the research focus and high fields in canonical order", () => {
    const tree = explainResearchChoice({
      nationId: "usa",
      rivalId: undefined,
      rivalTensionFloor: 5,
      traits: ["kamikaze"],
      focus: ["TORPEDOES"],
      high: new Set(["TORPEDOES", "GUNNERY"]),
    });
    expect(tree.formulaId).toBe("ai.research_choice");
    expect(tree.inputs).toMatchObject({ rivalId: "none", focusFields: "TORPEDOES" });
    expect(tree.inputs["highFields"]).toBe("GUNNERY,TORPEDOES");
    expect(tree.result).toBe(2);
  });
});
