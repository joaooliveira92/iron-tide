import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CampaignSnapshot, CampaignState, InvasionTarget } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, createEnvelope, sha256Hex } from "@bluewave/deterministic";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { CURRENT_COMPATIBILITY_VERSION } from "../src/compatibility.js";
import { SaveStore } from "../src/store.js";
import { expectFailureTag, runExit, unwrapSuccess } from "./harness.js";
import { FIXTURE_PRESTIGE_RULES } from "./prestige-fixture.js";

const TARGET: InvasionTarget = {
  warId: "war_1",
  invaderId: "GBR",
  areaId: "med_malta",
  month: "1880-03",
};

function state(targets: readonly InvasionTarget[] | undefined): CampaignState {
  const snapshot: CampaignSnapshot = {
    version: "1.0.0",
    turnNumber: SafeInt.ONE,
    campaignId: "invasion-target-roundtrip",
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
      ...(targets === undefined ? {} : { invasionTargets: [...targets] }),
    },
    politics: { relations: [], shells: {} },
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

describe("invasion target save/load parity", () => {
  let tmpDir: string;
  let store: SaveStore;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "persistence-invasion-target-"));
    store = new SaveStore();
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  function tamper(edit: (wars: Record<string, unknown>) => void): void {
    const pointer = JSON.parse(readFileSync(join(tmpDir, "pointer.json"), "utf8")) as {
      activeSaveId: string;
    };
    const file = join(tmpDir, pointer.activeSaveId, "campaign.json");
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      snapshot: { wars: Record<string, unknown> };
    };
    edit(raw.snapshot.wars);
    writeFileSync(file, JSON.stringify(raw));
  }

  it("round-trips a selected target and the hash exactly", () => {
    const saved = state([TARGET]);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));

    expect(loaded.warnings).toEqual([]);
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect(canonicalSerialize(loaded.state.snapshot)).toBe(canonicalSerialize(saved.snapshot));
    expect(loaded.state.snapshot.wars.invasionTargets).toEqual([TARGET]);
  });

  it("loads a save without targets with the field absent and the hash unchanged", () => {
    const saved = state(undefined);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));

    expect(loaded.warnings).toEqual([]);
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect("invasionTargets" in loaded.state.snapshot.wars).toBe(false);
  });

  it("loads the released corpus save of the current version byte-identically with the field absent", () => {
    const corpus = join(
      import.meta.dirname,
      "fixtures",
      "save-corpus",
      CURRENT_COMPATIBILITY_VERSION,
    );
    const first = store.list(corpus)[0]!;
    const loaded = unwrapSuccess(runExit(store.load(corpus)));

    expect("invasionTargets" in loaded.state.snapshot.wars).toBe(false);
    expect(loaded.state.snapshot.compatibilityVersion).toBe(CURRENT_COMPATIBILITY_VERSION);
    expect(first.snapshotHash).toBe(loaded.state.envelope.bodyHash);
  });

  it("refuses a save holding a malformed, short or over-keyed target", () => {
    for (const bad of [
      { ...TARGET, warId: "" },
      { ...TARGET, invaderId: "" },
      { ...TARGET, areaId: "" },
      { ...TARGET, month: "1880-13" },
      { ...TARGET, extra: "x" },
      { warId: "war_1" },
      "not-an-object",
    ]) {
      store.save(state([TARGET]), tmpDir);
      tamper((wars) => {
        wars["invasionTargets"] = [bad];
      });
      expectFailureTag(runExit(store.load(tmpDir)), "PERSISTENCE_CORRUPT_SAVE");
    }
  });
});
