import type {
  CampaignSnapshot,
  CompiledDesignVersion,
  FleetState,
  NationState,
  Ship,
  WarState,
} from "@bluewave/campaign";
import type { FuelShortageRules } from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { FIXTURE_PRESTIGE_RULES } from "@bluewave/test-support";
import { describe, expect, it } from "vite-plus/test";
import { MonthExecutor } from "../src/index.js";

const RULES: FuelShortageRules = {
  sectionVersion: 1,
  oilAccessNationIds: ["USA"],
  baseBp: 10_000,
  perWarMonthBp: 0,
  maxNationBp: 10_000,
  blockadeMultiplierBp: 10_000,
  referenceDisplacementKg: 1_000_000,
  mixedShareBp: 10_000,
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [
      {
        title: "Rule the Waves 3 manual",
        author: "Naval War Simulations / Matrix Games",
        year: 2023,
        page: "77",
        section: "Fuel shortage",
      },
    ],
    note: "PROVISIONAL test fixture",
  },
};

function ship(
  id: string,
  nationId: string,
  designVersionId: string,
  over: Partial<Ship> = {},
): Ship {
  return {
    id,
    name: id,
    classId: "cruiser",
    nationId,
    locationAreaId: "a-1",
    designVersionId,
    hitPoints: SafeInt(100),
    maxHitPoints: SafeInt(100),
    speed: SafeInt(10),
    firepower: SafeInt(10),
    armor: SafeInt(10),
    isUnderConstruction: false,
    constructionProgress: SafeInt(100),
    constructionTotalWork: SafeInt(100),
    readiness: "ACTIVE",
    crewQuality: SafeInt(100),
    ...over,
  };
}

function nation(id: string, fleets: FleetState[]): NationState {
  return {
    prestige: SafeInt(50),
    id,
    name: id,
    tag: id,
    treasury: SafeInt(1000),
    income: SafeInt(100),
    expenses: SafeInt(50),
    baseResources: SafeInt(0),
    navalAppropriationRateBp: SafeInt(2000),
    maintenanceCost: SafeInt(0),
    fleets,
    divisions: [],
    research: {
      nationId: id,
      technologies: [],
      fieldPriorities: {},
      researchBudget: SafeInt(0),
      activeCandidates: new Map(),
      discoveredTechs: [],
    },
    constructionProjects: [],
    isPlayable: id === "GBR",
    isAI: id !== "GBR",
  };
}

function wars(atWar: boolean): WarState {
  return {
    wars: atWar
      ? [
          {
            id: "w1",
            attackerSideId: "a",
            defenderSideId: "d",
            attackerSideMembers: ["FRA", "USA"],
            defenderSideMembers: ["GBR"],
            attackerWarScore: 0,
            defenderWarScore: 0,
            attackerId: "FRA",
            defenderId: "GBR",
            startDate: "1880-01",
            status: "ACTIVE",
          },
        ]
      : [],
    battles: [],
    participantMemberships: [],
    blockadeState: [],
    battleManifests: [],
  };
}

function design(id: string, fuelType?: "OIL" | "MIXED"): CompiledDesignVersion {
  return {
    designVersionId: id,
    normalizedDisplacementKg: SafeInt(1_000_000),
    ...(fuelType === undefined ? {} : { fuelType }),
  } as CompiledDesignVersion;
}

interface Scenario {
  readonly atWar?: boolean;
  readonly gbrShips: readonly Ship[];
  readonly destination?: string;
  readonly usaShips?: readonly Ship[];
}

function snapshot(s: Scenario): CampaignSnapshot {
  const fleet = (id: string, nationId: string, ships: readonly Ship[], destination?: string) => ({
    id,
    nationId,
    name: id,
    locationAreaId: "a-1",
    ...(destination === undefined ? {} : { destinationAreaId: destination }),
    ships: [...ships],
  });
  return {
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    version: "0.1.0",
    turnNumber: SafeInt(5),
    campaignId: "fuel-shortage",
    startYear: 1880,
    startMonth: 1,
    strategicWeather: [],
    slots: [
      { nationId: "GBR", type: "playable" },
      { nationId: "FRA", type: "ai" },
      { nationId: "USA", type: "ai" },
    ],
    world: { areas: [], routes: [], ports: [] },
    nations: new Map([
      ["GBR", nation("GBR", [fleet("fleet-gbr", "GBR", s.gbrShips, s.destination)])],
      ["FRA", nation("FRA", [])],
      ["USA", nation("USA", [fleet("fleet-usa", "USA", s.usaShips ?? [])])],
    ]),
    wars: wars(s.atWar !== false),
    politics: { relations: [], shells: {} },
    intelligence: { shells: {} },
    designs: new Map([
      ["d-coal", design("d-coal")],
      ["d-oil", design("d-oil", "OIL")],
      ["d-mixed", design("d-mixed", "MIXED")],
    ]),
    designFamilies: new Map(),
    rulesetVersion: "0.1.0",
    compatibilityVersion: "0.1.0",
  };
}

function run(s: Scenario, rules: FuelShortageRules | null = RULES) {
  return new MonthExecutor().execute(
    snapshot(s),
    [],
    "fuel-shortage-seed",
    new DiagnosticCollector(),
    undefined,
    rules === null ? { playerNationId: "GBR" } : { playerNationId: "GBR", fuelShortage: rules },
  );
}

const gbrShip = (result: ReturnType<typeof run>, id: string) =>
  result.finalSnapshot.nations
    .get("GBR")!
    .fleets.flatMap((f) => f.ships)
    .find((s) => s.id === id)!;
const events = (result: ReturnType<typeof run>) =>
  result.eventLedger.all.filter((e) => e.body.kind === "FuelShortageSuffered").map((e) => e.body);
const draws = (result: ReturnType<typeof run>) =>
  result.randomLedger.all.filter((d) => d.streamId === "fuel/shortage");

describe("#1005: fuel shortage in the fleet movement phase", () => {
  it("never affects a coal ship and draws nothing for it", () => {
    const result = run({ gbrShips: [ship("c1", "GBR", "d-coal")] });
    expect(gbrShip(result, "c1").fuelShortage).toBeUndefined();
    expect(draws(result)).toEqual([]);
    expect(events(result)).toEqual([]);
  });

  it("marks an oil ship of an oil-less nation at war and cancels its ordered move", () => {
    const result = run({ gbrShips: [ship("o1", "GBR", "d-oil")], destination: "a-2" });
    expect(gbrShip(result, "o1").fuelShortage).toBe(true);
    const fleet = result.finalSnapshot.nations.get("GBR")!.fleets[0]!;
    expect(fleet.destinationAreaId).toBeUndefined();
    expect(events(result)).toEqual([
      expect.objectContaining({
        nationId: "GBR",
        affectedShipIds: ["o1"],
        cancelledMoveFleetIds: ["fleet-gbr"],
        warMonths: expect.any(Number),
        blockaded: false,
      }),
    ]);
    expect(draws(result)).toEqual([
      expect.objectContaining({
        entityKey: expect.stringMatching(/^GBR\/o1\//),
        outcome: "HIT",
        reasonCode: "FUEL_SHORTAGE",
        phase: "fleet_movement",
      }),
    ]);
  });

  it("leaves a nation with oil access unaffected", () => {
    const result = run({
      gbrShips: [],
      usaShips: [ship("u1", "USA", "d-oil")],
    });
    const usa = result.finalSnapshot.nations.get("USA")!.fleets[0]!.ships[0]!;
    expect(usa.fuelShortage).toBeUndefined();
    expect(draws(result)).toEqual([]);
  });

  it("treats a mixed plant as exposed, and as immune only when its share is zero", () => {
    const exposed = run({ gbrShips: [ship("m1", "GBR", "d-mixed")] });
    expect(gbrShip(exposed, "m1").fuelShortage).toBe(true);
    const immune = run({ gbrShips: [ship("m1", "GBR", "d-mixed")] }, { ...RULES, mixedShareBp: 0 });
    expect(gbrShip(immune, "m1").fuelShortage).toBeUndefined();
  });

  it("does nothing in peace and clears a stale marker", () => {
    const result = run({
      atWar: false,
      gbrShips: [ship("o1", "GBR", "d-oil", { fuelShortage: true })],
    });
    expect(gbrShip(result, "o1").fuelShortage).toBeUndefined();
    expect(draws(result)).toEqual([]);
  });

  it("is dormant without the ruleset section", () => {
    const result = run({ gbrShips: [ship("o1", "GBR", "d-oil")] }, null);
    expect(gbrShip(result, "o1").fuelShortage).toBeUndefined();
    expect(draws(result)).toEqual([]);
  });

  it("repeats the same draws for the same seed", () => {
    const a = run({ gbrShips: [ship("o1", "GBR", "d-oil")] });
    const b = run({ gbrShips: [ship("o1", "GBR", "d-oil")] });
    expect(draws(a)).toEqual(draws(b));
  });
});
