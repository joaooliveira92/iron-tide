import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ActiveTreaty, CampaignSnapshot, CampaignState } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, createEnvelope, sha256Hex } from "@bluewave/deterministic";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { CURRENT_COMPATIBILITY_VERSION } from "../src/compatibility.js";
import { SaveStore } from "../src/store.js";
import { expectFailureTag, runExit, unwrapSuccess } from "./harness.js";
import { FIXTURE_PRESTIGE_RULES } from "./prestige-fixture.js";

const TREATY: ActiveTreaty = {
  version: 1,
  status: "ACTIVE",
  signedMonth: "1906-03",
  expiresMonth: "1916-03",
  signatories: ["GBR", "RUS"],
  classes: [
    {
      id: "capital",
      hullTypes: ["battleship"],
      maxDisplacementKg: 35_000_000,
      maxCaliberUm: 406_000,
    },
  ],
  quotasKg: { GBR: 70_000_000, RUS: 10_000_000 },
  cheating: {
    displacementBp: 1000,
    forbiddenGovernments: ["liberal_democracy"],
    detectionBp: 600,
    scandalTension: 3,
    scandalPrestige: 2,
  },
  salvageBp: 5000,
  covertDesignIds: ["rus-bb-1"],
  exposedNationIds: [],
};

function state(treaty: ActiveTreaty | undefined): CampaignState {
  const snapshot: CampaignSnapshot = {
    version: "1.0.0",
    turnNumber: SafeInt.ONE,
    campaignId: "arms-treaty-roundtrip",
    startYear: 1880,
    startMonth: 1,
    strategicWeather: [],
    slots: [{ nationId: "GBR", type: "playable" }],
    world: { areas: [], routes: [], ports: [] },
    nations: new Map(),
    wars: {
      wars: [],
      battles: [],
      participantMemberships: [],
      blockadeState: [],
      battleManifests: [],
    },
    politics: {
      relations: [],
      shells: {},
      ...(treaty === undefined ? {} : { activeTreaty: treaty }),
    },
    intelligence: { shells: {} },
    designs: new Map(),
    designFamilies: new Map(),
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    rulesetVersion: "1.0.0",
    compatibilityVersion: CURRENT_COMPATIBILITY_VERSION,
  };
  const envelope = createEnvelope("campaign-snapshot", CURRENT_COMPATIBILITY_VERSION, snapshot);
  const rawHash = sha256Hex(canonicalSerialize({ snapshot, envelope }));
  return { snapshot, envelope, rawHash };
}

describe("arms treaty save/load parity", () => {
  let tmpDir: string;
  let store: SaveStore;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "persistence-arms-treaty-"));
    store = new SaveStore();
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  function tamper(edit: (politics: Record<string, unknown>) => void): void {
    const pointer = JSON.parse(readFileSync(join(tmpDir, "pointer.json"), "utf8")) as {
      activeSaveId: string;
    };
    const file = join(tmpDir, pointer.activeSaveId, "campaign.json");
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      snapshot: { politics: Record<string, unknown> };
    };
    edit(raw.snapshot.politics);
    writeFileSync(file, JSON.stringify(raw));
  }

  it("round-trips an active treaty and the hash exactly", () => {
    const saved = state(TREATY);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));

    expect(loaded.warnings).toEqual([]);
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect(canonicalSerialize(loaded.state.snapshot)).toBe(canonicalSerialize(saved.snapshot));
    expect(loaded.state.snapshot.politics.activeTreaty).toEqual(TREATY);
  });

  it("loads a save without a treaty with the field absent and the hash unchanged", () => {
    const saved = state(undefined);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));

    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect("activeTreaty" in loaded.state.snapshot.politics).toBe(false);
  });

  it("loads the released corpus save byte-identically with the field absent", () => {
    const corpus = join(
      import.meta.dirname,
      "fixtures",
      "save-corpus",
      CURRENT_COMPATIBILITY_VERSION,
    );
    const first = store.list(corpus)[0]!;
    const loaded = unwrapSuccess(runExit(store.load(corpus)));

    expect("activeTreaty" in loaded.state.snapshot.politics).toBe(false);
    expect(first.snapshotHash).toBe(loaded.state.envelope.bodyHash);
  });

  it("refuses a malformed or over-keyed treaty", () => {
    for (const bad of [
      { ...TREATY, status: "PAUSED" },
      { ...TREATY, signedMonth: "1906-13" },
      { ...TREATY, extra: "x" },
      { ...TREATY, quotasKg: { GBR: 1.5 } },
      "not-an-object",
    ]) {
      store.save(state(TREATY), tmpDir);
      tamper((politics) => {
        politics["activeTreaty"] = bad;
      });
      expectFailureTag(runExit(store.load(tmpDir)), "PERSISTENCE_CORRUPT_SAVE");
    }
  });
});
