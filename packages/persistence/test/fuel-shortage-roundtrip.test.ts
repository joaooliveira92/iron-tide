import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  CampaignSnapshot,
  CampaignState,
  CompiledDesignVersion,
  NationState,
  Ship,
} from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, createEnvelope, sha256Hex } from "@bluewave/deterministic";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { CURRENT_COMPATIBILITY_VERSION } from "../src/compatibility.js";
import { SaveStore } from "../src/store.js";
import { runExit, unwrapSuccess } from "./harness.js";
import { FIXTURE_PRESTIGE_RULES } from "./prestige-fixture.js";

const design = (id: string, fuelType?: "OIL" | "MIXED"): CompiledDesignVersion => ({
  designVersionId: id,
  designFamilyId: "fam",
  className: "Test class",
  nationId: "uk",
  hullType: "KE",
  normalizedDisplacementKg: SafeInt(1_000_000),
  normalizedSpeedUms: SafeInt(10_000_000),
  normalizedArmorUm: SafeInt(0),
  hitPoints: SafeInt(100),
  mainGunsCaliber: SafeInt(0),
  mainGunsCount: SafeInt(0),
  machineryType: "steam",
  crewComplement: SafeInt(10),
  contentVersion: "t",
  compiledHash: "h",
  ...(fuelType === undefined ? {} : { fuelType }),
});

const ship = (id: string, designVersionId: string, short: boolean): Ship => ({
  id,
  name: id,
  classId: "Test class",
  nationId: "uk",
  locationAreaId: "area-1",
  designVersionId,
  hitPoints: SafeInt(100),
  maxHitPoints: SafeInt(100),
  speed: SafeInt(10),
  firepower: SafeInt(1),
  armor: SafeInt(1),
  isUnderConstruction: false,
  constructionProgress: SafeInt(0),
  constructionTotalWork: SafeInt(0),
  readiness: "ACTIVE",
  crewQuality: SafeInt(100),
  ...(short ? { fuelShortage: true as const } : {}),
});

function nation(): NationState {
  return {
    id: "uk",
    name: "United Kingdom",
    tag: "UK",
    treasury: SafeInt(500),
    income: SafeInt(100),
    expenses: SafeInt(38),
    baseResources: SafeInt(6000),
    navalAppropriationRateBp: SafeInt(2000),
    maintenanceCost: SafeInt(16),
    prestige: SafeInt(20),
    fleets: [
      {
        id: "fleet-1",
        nationId: "uk",
        name: "Fleet",
        locationAreaId: "area-1",
        ships: [ship("short", "d_oil", true), ship("plain", "d_coal", false)],
      },
    ],
    divisions: [],
    research: {
      nationId: "uk",
      technologies: [],
      fieldPriorities: { MACHINERY: SafeInt(4) },
      researchBudget: SafeInt(5),
      standingResearchBudget: SafeInt(5),
      activeCandidates: new Map(),
      discoveredTechs: [],
    },
    constructionProjects: [],
    isPlayable: true,
    isAI: false,
  };
}

function state(): CampaignState {
  const snapshot: CampaignSnapshot = {
    version: "1.0.0",
    turnNumber: SafeInt.ONE,
    campaignId: "fuel-shortage-roundtrip",
    startYear: 1880,
    startMonth: 1,
    strategicWeather: [],
    slots: [{ nationId: "uk", type: "playable" }],
    world: { areas: [{ id: "area-1", name: "Test Area", type: "sea" }], routes: [], ports: [] },
    nations: new Map([["uk", nation()]]),
    wars: {
      wars: [],
      battles: [],
      participantMemberships: [],
      blockadeState: [],
      battleManifests: [],
    },
    politics: { relations: [], shells: {} },
    intelligence: { shells: {} },
    designs: new Map([
      ["d_oil", design("d_oil", "OIL")],
      ["d_mixed", design("d_mixed", "MIXED")],
      ["d_coal", design("d_coal")],
    ]),
    designFamilies: new Map(),
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    rulesetVersion: "1.0.0",
    compatibilityVersion: CURRENT_COMPATIBILITY_VERSION,
  };
  const envelope = createEnvelope("campaign-snapshot", CURRENT_COMPATIBILITY_VERSION, snapshot);
  const rawHash = sha256Hex(canonicalSerialize({ snapshot, envelope }));
  return { snapshot, envelope, rawHash };
}

describe("#1005 fuel shortage save/load parity", () => {
  let tmpDir: string;
  let store: SaveStore;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "persistence-fuel-shortage-"));
    store = new SaveStore();
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("round-trips the design fuel type and the ship marker with an identical snapshot and hash", () => {
    const saved = state();
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));

    expect(loaded.warnings).toEqual([]);
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect(canonicalSerialize(loaded.state.snapshot)).toBe(canonicalSerialize(saved.snapshot));
    expect(loaded.state.snapshot.designs.get("d_oil")!.fuelType).toBe("OIL");
    expect(loaded.state.snapshot.designs.get("d_mixed")!.fuelType).toBe("MIXED");
    expect("fuelType" in loaded.state.snapshot.designs.get("d_coal")!).toBe(false);
    const [short, plain] = loaded.state.snapshot.nations.get("uk")!.fleets[0]!.ships;
    expect(short!.fuelShortage).toBe(true);
    expect("fuelShortage" in plain!).toBe(false);
  });
});
