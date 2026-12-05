import { describe, expect, it } from "vite-plus/test";
import { MAX_HIGH_PRIORITY_FIELDS } from "@bluewave/content-schema";
import {
  AI_RIVAL_TENSION_FLOOR,
  applyResearchFocus,
  prefersShipProjects,
  researchFocusFields,
  rivalOf,
} from "../src/aiPosture";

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
      { nationA: "a", nationB: "b", tension: AI_RIVAL_TENSION_FLOOR },
      { nationA: "c", nationB: "a", tension: AI_RIVAL_TENSION_FLOOR + 2 },
    ]);
    expect(rivalOf(snap, "a")).toBe("c");
  });

  it("ignores calm, allied and pact relations", () => {
    const snap = politics([
      { nationA: "a", nationB: "b", tension: AI_RIVAL_TENSION_FLOOR - 1 },
      { nationA: "a", nationB: "c", tension: 9, relation: "allied" },
      { nationA: "a", nationB: "d", tension: 9, nap: true },
    ]);
    expect(rivalOf(snap, "a")).toBeUndefined();
  });

  it("treats a live war as the strongest rivalry and breaks ties by id", () => {
    const snap = politics([
      { nationA: "a", nationB: "z", tension: 9 },
      { nationA: "a", nationB: "m", relation: "at_war" },
      { nationA: "a", nationB: "k", relation: "at_war" },
    ]);
    expect(rivalOf(snap, "a")).toBe("k");
  });

  it("tolerates a snapshot without politics", () => {
    expect(rivalOf({} as never, "a")).toBeUndefined();
  });
});

describe("research focus", () => {
  it("is empty without traits or rival", () => {
    expect(researchFocusFields([], false)).toEqual([]);
  });

  it("adds gunnery, fire control and torpedoes against a rival, in canonical order", () => {
    expect(researchFocusFields([], true)).toEqual(["GUNNERY", "FIRE_CONTROL", "TORPEDOES"]);
  });

  it("merges trait fields without duplicates", () => {
    expect(researchFocusFields(["kamikaze", "technology_leader"], true)).toEqual([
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
  it("holds for a rival or a shipbuilding trait only", () => {
    expect(prefersShipProjects([], false)).toBe(false);
    expect(prefersShipProjects([], true)).toBe(true);
    expect(prefersShipProjects(["global_naval_power"], false)).toBe(true);
    expect(prefersShipProjects(["cautious"], false)).toBe(false);
  });
});
