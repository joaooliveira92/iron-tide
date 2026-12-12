import type {
  CampaignSnapshot,
  CompiledDesignVersion,
  DesignFamily,
  NationState,
  TechnologyDefinitionData,
} from "../src/state.js";
import {
  DYNAMIC_STATE_HASH_CONTEXT,
  UNIFIED_SNAPSHOT_HASH_CONTEXT,
  dynamicStateHash,
  missingSnapshotHashFields,
  snapshotConcurrencyToken,
  unifiedSnapshotHash,
} from "../src/snapshotHash.js";
import { SafeInt } from "@bluewave/contracts";
import { describe, expect, it } from "vite-plus/test";

const PRESTIGE_RULES = {
  lowerBound: SafeInt(0),
  upperBound: SafeInt(100),
  sackingThreshold: SafeInt(10),
  sackingProbabilityBp: SafeInt(2_500),
  rules: {
    UNPAID_FUNDS: { kind: "PROPORTIONAL_LOSS" as const, basisPoints: SafeInt(300) },
    BATTLE_LOST: { kind: "PROPORTIONAL_LOSS" as const, basisPoints: SafeInt(500) },
    BATTLE_WON: { kind: "FIXED_GAIN" as const, amount: SafeInt(1) },
  },
};

function nation(activeCandidates: Map<string, string>): NationState {
  return {
    id: "uk",
    name: "United Kingdom",
    tag: "GBR",
    treasury: SafeInt(100),
    income: SafeInt(10),
    expenses: SafeInt(5),
    baseResources: SafeInt(10),
    navalAppropriationRateBp: SafeInt(1_000),
    maintenanceCost: SafeInt(1),
    prestige: SafeInt(20),
    fleets: [],
    divisions: [],
    research: {
      nationId: "uk",
      technologies: [],
      fieldPriorities: {},
      researchBudget: SafeInt(0),
      activeCandidates,
      discoveredTechs: [],
    },
    constructionProjects: [],
    isPlayable: true,
    isAI: false,
  };
}

function design(id: string): CompiledDesignVersion {
  return {
    designVersionId: id,
    designFamilyId: "family-a",
    className: "A",
    nationId: "uk",
    hullType: "battleship",
    normalizedDisplacementKg: SafeInt(1_000),
    normalizedSpeedUms: SafeInt(1_000),
    normalizedArmorUm: SafeInt(1_000),
    hitPoints: SafeInt(10),
    mainGunsCaliber: SafeInt(10),
    mainGunsCount: SafeInt(4),
    machineryType: "steam",
    crewComplement: SafeInt(100),
    contentVersion: "0.1.0",
    compiledHash: "a".repeat(64),
  };
}

function family(id: string): DesignFamily {
  return {
    designFamilyId: id,
    nationId: "uk",
    rootDesignVersionId: "design-a",
    memberDesignVersionIds: ["design-a"],
    familyCreationMonth: "1880-01",
  };
}

function snapshot(overrides: Partial<CampaignSnapshot> = {}): CampaignSnapshot {
  return {
    version: "0.1.0",
    turnNumber: SafeInt(0),
    campaignId: "campaign-test",
    startYear: 1880,
    startMonth: 1,
    slots: [{ nationId: "uk", type: "playable" }],
    world: { areas: [], routes: [], ports: [] },
    nations: new Map([["uk", nation(new Map([["torpedo", "tech-a"]]))]]),
    wars: {
      wars: [],
      battles: [],
      participantMemberships: [],
      blockadeState: [],
      battleManifests: [],
    },
    politics: { relations: [], shells: {} },
    intelligence: { shells: {} },
    designs: new Map([["design-a", design("design-a")]]),
    designFamilies: new Map([["family-a", family("family-a")]]),
    strategicWeather: [],
    prestigeRules: PRESTIGE_RULES,
    rulesetVersion: "1.0.0",
    compatibilityVersion: "4.0.0",
    ...overrides,
  };
}

describe("unified snapshot hash", () => {
  it("is stable for the same snapshot and carries an explicit version and domain", () => {
    const first = snapshot();
    expect(unifiedSnapshotHash(first)).toBe(unifiedSnapshotHash(snapshot()));
    expect(UNIFIED_SNAPSHOT_HASH_CONTEXT).toBe("bluewave/campaign/snapshot/v1");
  });

  it("changes when a Map-backed nation field changes", () => {
    const changed = snapshot({
      nations: new Map([
        ["uk", { ...nation(new Map([["torpedo", "tech-a"]])), treasury: SafeInt(101) }],
      ]),
    });
    expect(unifiedSnapshotHash(changed)).not.toBe(unifiedSnapshotHash(snapshot()));
  });

  it("changes when a design changes", () => {
    const changed = snapshot({
      designs: new Map([["design-a", { ...design("design-a"), hitPoints: SafeInt(11) }]]),
    });
    expect(unifiedSnapshotHash(changed)).not.toBe(unifiedSnapshotHash(snapshot()));
  });

  it("changes when a design family changes", () => {
    const changed = snapshot({
      designFamilies: new Map([
        ["family-a", { ...family("family-a"), memberDesignVersionIds: ["design-a", "design-b"] }],
      ]),
    });
    expect(unifiedSnapshotHash(changed)).not.toBe(unifiedSnapshotHash(snapshot()));
  });

  it("changes when active research candidates change", () => {
    const changed = snapshot({
      nations: new Map([["uk", nation(new Map([["torpedo", "tech-b"]]))]]),
    });
    expect(unifiedSnapshotHash(changed)).not.toBe(unifiedSnapshotHash(snapshot()));
  });

  it("changes when prestige rules or the player nation change", () => {
    const prestige = snapshot({
      prestigeRules: { ...PRESTIGE_RULES, sackingThreshold: SafeInt(11) },
    });
    const playerNation = snapshot({
      slots: [{ nationId: "france", type: "playable" }],
    });
    const base = unifiedSnapshotHash(snapshot());
    expect(unifiedSnapshotHash(prestige)).not.toBe(base);
    expect(unifiedSnapshotHash(playerNation)).not.toBe(base);
  });
});

describe("dynamic state hash", () => {
  const tech = (techId: string): TechnologyDefinitionData => ({
    techId,
    researchFieldId: "HULL_CONSTRUCTION",
    cost: SafeInt(500),
    discoveryWeight: SafeInt(1),
    prerequisites: [],
    availabilityMonth: SafeInt(1000),
  });
  const withTechnologies = (technologies: TechnologyDefinitionData[]) =>
    snapshot({ world: { areas: [], routes: [], ports: [], technologies } });

  it("ignores the static technology catalogue", () => {
    const base = dynamicStateHash(withTechnologies([tech("a")]));
    expect(dynamicStateHash(withTechnologies([tech("a"), tech("b")]))).toBe(base);
    expect(dynamicStateHash(withTechnologies([]))).toBe(base);
    expect(unifiedSnapshotHash(withTechnologies([tech("a"), tech("b")]))).not.toBe(
      unifiedSnapshotHash(withTechnologies([tech("a")])),
    );
  });

  it("still covers every other world and nation field", () => {
    const base = dynamicStateHash(snapshot());
    expect(
      dynamicStateHash(
        snapshot({
          world: {
            areas: [],
            routes: [],
            ports: [],
            possessions: [{ id: "p", nationId: "uk", areaId: "a" }],
          },
        }),
      ),
    ).not.toBe(base);
    expect(
      dynamicStateHash(
        snapshot({
          nations: new Map([
            ["uk", { ...nation(new Map([["torpedo", "tech-a"]])), treasury: SafeInt(101) }],
          ]),
        }),
      ),
    ).not.toBe(base);
  });

  it("has its own domain and is the concurrency token", () => {
    expect(DYNAMIC_STATE_HASH_CONTEXT).toBe("bluewave/campaign/dynamic-state/v1");
    expect(dynamicStateHash(snapshot())).not.toBe(unifiedSnapshotHash(snapshot()));
    expect(snapshotConcurrencyToken(snapshot())).toBe(dynamicStateHash(snapshot()));
  });

  it("hashes an unchanged snapshot object once and a replaced one afresh", () => {
    let reads = 0;
    const counted = snapshot();
    Object.defineProperty(counted, "rulesetVersion", {
      get() {
        reads += 1;
        return "r1";
      },
      enumerable: true,
    });
    const first = snapshotConcurrencyToken(counted);
    const reads1 = reads;
    expect(snapshotConcurrencyToken(counted)).toBe(first);
    expect(reads).toBe(reads1);
    const replaced = { ...snapshot(), rulesetVersion: "r2" } as CampaignSnapshot;
    expect(snapshotConcurrencyToken(replaced)).not.toBe(first);
  });

  it("does not mutate its input", () => {
    const input = withTechnologies([tech("a")]);
    dynamicStateHash(input);
    expect(input.world.technologies).toHaveLength(1);
  });
});

describe("snapshot hash completeness guard", () => {
  it("covers every field of the authoritative snapshot", () => {
    expect(missingSnapshotHashFields(snapshot())).toEqual([]);
  });

  it("names a field that the hash subject does not cover", () => {
    const extended = { ...snapshot(), futureAuthority: 1 } as CampaignSnapshot;
    expect(missingSnapshotHashFields(extended)).toEqual(["futureAuthority"]);
  });
});
