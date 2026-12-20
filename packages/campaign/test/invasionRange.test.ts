import { SafeInt } from "@bluewave/contracts";
import type { InvasionRules } from "@bluewave/content-schema";
import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  evaluateInvasionTarget,
  invasionRange,
  invasionRangeNm,
  invasionRangeReadout,
  isWithinInvasionRange,
  seaDistancesKm,
  type InvasionSnapshot,
} from "../src/index.js";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "fixture",
} as const;

function rules(patch: Partial<InvasionRules> = {}): InvasionRules {
  return {
    sectionVersion: 1,
    routeDistanceUnit: "km",
    defaultRangeNm: 1000,
    modifiers: {
      amphibiousPerTechBp: 1000,
      globalNavalPowerBp: 2000,
      surpriseAttackBp: 3000,
      surpriseAttackWindowMonths: 12,
      blockadeReductionBp: 5000,
    },
    homeAreaProtected: true,
    provenance,
    ...patch,
  };
}

interface FixtureOptions {
  readonly traits?: string[];
  readonly discoveredTechs?: string[];
  readonly blockade?: boolean;
  readonly warStart?: string;
  readonly leg?: number;
  readonly status?: "ACTIVE" | "DECLARED_NOT_ACTIVE" | "ENDED";
}

function fixture(options: FixtureOptions = {}): InvasionSnapshot {
  const leg = SafeInt(options.leg ?? 926);
  const nation = (homeAreaId: string, traits: string[], techs: string[]) => ({
    homeAreaId,
    traits,
    research: { discoveredTechs: techs },
  });
  return {
    nations: new Map([
      ["uk", nation("uk_home", options.traits ?? [], options.discoveredTechs ?? [])],
      ["fr", nation("fr_home", [], [])],
      ["it", nation("it_home", [], [])],
    ]),
    world: {
      areas: [
        { id: "uk_home", type: "coastal" },
        { id: "sea_a", type: "sea" },
        { id: "sea_b", type: "sea" },
        { id: "fr_colony", type: "coastal" },
        { id: "fr_home", type: "coastal" },
        { id: "it_home", type: "coastal" },
        { id: "inland", type: "land" },
      ],
      routes: [
        { from: "uk_home", to: "sea_a", type: "sea", distance: leg },
        { from: "sea_a", to: "sea_b", type: "sea", distance: leg },
        { from: "sea_b", to: "fr_colony", type: "sea", distance: SafeInt(10) },
        { from: "sea_b", to: "fr_home", type: "sea", distance: SafeInt(10) },
        { from: "uk_home", to: "inland", type: "land", distance: SafeInt(1) },
      ],
      ports: [
        { areaId: "uk_home", nationId: "uk" },
        { areaId: "fr_home", nationId: "fr" },
      ],
      possessions: [
        { nationId: "uk", areaId: "uk_home" },
        { nationId: "fr", areaId: "fr_colony" },
        { nationId: "fr", areaId: "fr_home" },
        { nationId: "it", areaId: "it_home" },
      ],
      technologies: [
        { techId: "amph_1", researchFieldId: "AMPHIBIOUS_OPERATIONS" },
        { techId: "amph_2", researchFieldId: "AMPHIBIOUS_OPERATIONS" },
        { techId: "gun_1", researchFieldId: "GUNNERY" },
      ],
    },
    wars: {
      wars: [
        {
          id: "war_1",
          attackerId: "uk",
          attackerSideMembers: ["uk"],
          defenderSideMembers: ["fr"],
          startDate: options.warStart ?? "1880-01-01",
          status: options.status ?? "ACTIVE",
        },
      ],
      blockadeState: options.blockade
        ? [{ blockadedNationId: "uk", establishedMonth: "1880-03" }]
        : [],
    },
  };
}

const MONTH = "1880-06";

describe("seaDistancesKm", () => {
  it("returns weighted shortest distances over sea routes only", () => {
    const distances = seaDistancesKm(fixture().world, ["uk_home"]);
    expect(distances.get("uk_home")).toBe(0);
    expect(distances.get("sea_b")).toBe(1852);
    expect(distances.get("fr_colony")).toBe(1862);
    expect(distances.has("inland")).toBe(false);
  });

  it("picks the cheaper of two routes and is independent of source order", () => {
    const world = fixture().world;
    const shortcut: InvasionSnapshot["world"] = {
      ...world,
      routes: [
        ...world.routes,
        { from: "uk_home", to: "sea_b", type: "sea", distance: SafeInt(500) },
      ],
    };
    expect(seaDistancesKm(shortcut, ["uk_home"]).get("sea_b")).toBe(500);
    const sorted = (m: ReadonlyMap<string, number>) =>
      [...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    expect(sorted(seaDistancesKm(world, ["uk_home", "fr_home"]))).toEqual(
      sorted(seaDistancesKm(world, ["fr_home", "uk_home"])),
    );
  });
});

describe("invasion range modifiers", () => {
  it("is the base range with no modifier active", () => {
    const range = invasionRange(fixture(), rules(), "uk", MONTH);
    expect(range.modifiers).toEqual([]);
    expect(invasionRangeNm(range)).toBe(1000);
  });

  it("uses a per-nation base range when authored", () => {
    const range = invasionRange(fixture(), rules({ nationRangeNm: { uk: 4000 } }), "uk", MONTH);
    expect(invasionRangeNm(range)).toBe(4000);
  });

  it("increases with amphibious research in that field only", () => {
    const range = invasionRange(
      fixture({ discoveredTechs: ["amph_1", "amph_2", "gun_1"] }),
      rules(),
      "uk",
      MONTH,
    );
    expect(range.modifiers).toEqual([{ id: "amphibious", bp: 2000 }]);
    expect(invasionRangeNm(range)).toBe(1200);
  });

  it("increases for the global naval power trait", () => {
    const range = invasionRange(fixture({ traits: ["global_naval_power"] }), rules(), "uk", MONTH);
    expect(invasionRangeNm(range)).toBe(1200);
  });

  it("increases for surprise attack only within the first year of the war", () => {
    const traits = ["surprise_attack"];
    expect(invasionRangeNm(invasionRange(fixture({ traits }), rules(), "uk", "1880-12"))).toBe(
      1300,
    );
    expect(invasionRangeNm(invasionRange(fixture({ traits }), rules(), "uk", "1881-01"))).toBe(
      1000,
    );
    expect(
      invasionRangeNm(invasionRange(fixture({ traits, status: "ENDED" }), rules(), "uk", MONTH)),
    ).toBe(1000);
    expect(invasionRangeNm(invasionRange(fixture(), rules(), "uk", MONTH))).toBe(1000);
  });

  it("decreases while the invader is blockaded, reading blockadeState", () => {
    const blockaded = invasionRange(fixture({ blockade: true }), rules(), "uk", MONTH);
    expect(blockaded.modifiers).toEqual([{ id: "blockade", bp: -5000 }]);
    expect(invasionRangeNm(blockaded)).toBe(500);
    expect(invasionRangeNm(invasionRange(fixture({ blockade: true }), rules(), "fr", MONTH))).toBe(
      1000,
    );
    expect(
      invasionRangeNm(invasionRange(fixture({ blockade: true }), rules(), "uk", "1880-02")),
    ).toBe(1000);
  });

  it("never goes below zero and stacks additively", () => {
    const heavy = rules({ modifiers: { ...rules().modifiers, blockadeReductionBp: 10_000 } });
    const range = invasionRange(
      fixture({ blockade: true, traits: ["global_naval_power"] }),
      heavy,
      "uk",
      MONTH,
    );
    expect(range.multiplierBp).toBe(2000);
    const crushing = invasionRange(fixture({ blockade: true }), heavy, "uk", MONTH);
    expect(crushing.multiplierBp).toBe(0);
  });
});

describe("invasion range boundary", () => {
  it("accepts a distance of exactly the range and rejects one kilometre more", () => {
    const range = invasionRange(fixture(), rules(), "uk", MONTH);
    expect(isWithinInvasionRange(range, 1852)).toBe(true);
    expect(isWithinInvasionRange(range, 1853)).toBe(false);
  });

  it("treats a target at exactly the range as reachable and one beyond as unreachable", () => {
    const exact = fixture({ leg: 921 });
    const colony = evaluateInvasionTarget(exact, rules(), "war_1", "uk", "fr_colony", MONTH);
    expect(Result.isSuccess(colony)).toBe(true);
    if (Result.isSuccess(colony)) expect(colony.success.distanceKm).toBe(1852);
    const beyond = fixture({ leg: 922 });
    const out = evaluateInvasionTarget(beyond, rules(), "war_1", "uk", "fr_colony", MONTH);
    expect(Result.isFailure(out) && out.failure._tag).toBe("InvasionOutOfRange");
  });
});

describe("invasion target selection", () => {
  it("lists enemy possession areas with distance and range status", () => {
    const readout = invasionRangeReadout(fixture({ leg: 921 }), rules(), "war_1", "uk", MONTH);
    expect(Result.isSuccess(readout)).toBe(true);
    if (!Result.isSuccess(readout)) return;
    expect(readout.success.rangeNm).toBe(1000);
    expect(readout.success.candidates).toEqual([
      { areaId: "fr_colony", distanceKm: 1852, withinRange: true, protectedHome: false },
      { areaId: "fr_home", distanceKm: 1852, withinRange: true, protectedHome: true },
    ]);
  });

  it("reports an unreachable area as null distance and out of range", () => {
    const snapshot = fixture();
    const cut: InvasionSnapshot = {
      ...snapshot,
      world: {
        ...snapshot.world,
        routes: snapshot.world.routes.filter((r) => !(r.from === "sea_a" && r.to === "sea_b")),
      },
    };
    const outcome = evaluateInvasionTarget(cut, rules(), "war_1", "uk", "fr_colony", MONTH);
    expect(Result.isFailure(outcome)).toBe(true);
    if (Result.isFailure(outcome) && outcome.failure._tag === "InvasionOutOfRange")
      expect(outcome.failure.distanceKm).toBeNull();
  });

  it("rejects a target out of range with a tagged error", () => {
    const outcome = evaluateInvasionTarget(fixture(), rules(), "war_1", "uk", "fr_colony", MONTH);
    expect(Result.isFailure(outcome) && outcome.failure._tag).toBe("InvasionOutOfRange");
  });

  it("accepts a target in a declared war that has not seen combat", () => {
    const outcome = evaluateInvasionTarget(
      fixture({ status: "DECLARED_NOT_ACTIVE" }),
      rules(),
      "war_1",
      "uk",
      "fr_colony",
      MONTH,
    );
    expect(Result.isFailure(outcome) && outcome.failure._tag).not.toBe("InvasionNotAtWar");
  });

  it("rejects an invader that is not at war on that war", () => {
    for (const [invader, status] of [
      ["it", "ACTIVE"],
      ["uk", "ENDED"],
    ] as const) {
      const outcome = evaluateInvasionTarget(
        fixture({ status }),
        rules(),
        "war_1",
        invader,
        "fr_colony",
        MONTH,
      );
      expect(Result.isFailure(outcome) && outcome.failure._tag).toBe("InvasionNotAtWar");
    }
    const unknown = evaluateInvasionTarget(fixture(), rules(), "war_9", "uk", "fr_colony", MONTH);
    expect(Result.isFailure(unknown) && unknown.failure._tag).toBe("InvasionNotAtWar");
  });

  it("rejects an area that is not an enemy possession", () => {
    for (const areaId of ["uk_home", "it_home", "sea_a", "inland", "missing"]) {
      const outcome = evaluateInvasionTarget(
        fixture({ leg: 100 }),
        rules(),
        "war_1",
        "uk",
        areaId,
        MONTH,
      );
      expect(Result.isFailure(outcome) && outcome.failure._tag).toBe("InvasionTargetNotEnemy");
    }
  });

  it("protects a home area, and allows it when the protection is authored off", () => {
    const near = fixture({ leg: 100 });
    const protectedHome = evaluateInvasionTarget(near, rules(), "war_1", "uk", "fr_home", MONTH);
    expect(Result.isFailure(protectedHome) && protectedHome.failure._tag).toBe(
      "InvasionTargetProtected",
    );
    const open = evaluateInvasionTarget(
      near,
      rules({ homeAreaProtected: false }),
      "war_1",
      "uk",
      "fr_home",
      MONTH,
    );
    expect(Result.isSuccess(open)).toBe(true);
  });

  it("is deterministic across repeated evaluation", () => {
    const first = invasionRangeReadout(fixture({ leg: 921 }), rules(), "war_1", "uk", MONTH);
    const second = invasionRangeReadout(fixture({ leg: 921 }), rules(), "war_1", "uk", MONTH);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});
