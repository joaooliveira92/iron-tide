import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CampaignSnapshot, CampaignState, InvasionResult } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, createEnvelope, sha256Hex } from "@bluewave/deterministic";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { CURRENT_COMPATIBILITY_VERSION } from "../src/compatibility.js";
import { SaveStore } from "../src/store.js";
import { expectFailureTag, runExit, unwrapSuccess } from "./harness.js";
import { FIXTURE_PRESTIGE_RULES } from "./prestige-fixture.js";

const RESULT: InvasionResult = {
  warId: "war_1",
  invaderId: "GBR",
  defenderId: "FRA",
  areaId: "med_malta",
  month: "1880-03",
  outcome: "LANDED",
  marginBp: 4200,
  probabilityBp: 3100,
  drawBp: 900,
  battleId: "battle_war_1_med_malta_invasion_1880-03",
  victoryLevel: "major",
  transferredPossessionIds: ["poss_malta"],
};

function state(results: readonly InvasionResult[] | undefined): CampaignState {
  const snapshot: CampaignSnapshot = {
    version: "1.0.0",
    turnNumber: SafeInt.ONE,
    campaignId: "invasion-result-roundtrip",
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
      ...(results === undefined ? {} : { invasionResults: [...results] }),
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

describe("invasion result save/load parity", () => {
  let tmpDir: string;
  let store: SaveStore;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "persistence-invasion-result-"));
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

  it("round-trips the recorded results and the hash exactly", () => {
    const saved = state([RESULT]);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));
    expect(loaded.warnings).toEqual([]);
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect(canonicalSerialize(loaded.state.snapshot)).toBe(canonicalSerialize(saved.snapshot));
    expect(loaded.state.snapshot.wars.invasionResults).toEqual([RESULT]);
  });

  it("loads a save without results with the field absent and the hash unchanged", () => {
    const saved = state(undefined);
    store.save(saved, tmpDir);
    const loaded = unwrapSuccess(runExit(store.load(tmpDir)));
    expect(loaded.state.rawHash).toBe(saved.rawHash);
    expect("invasionResults" in loaded.state.snapshot.wars).toBe(false);
  });

  it("loads the released corpus save of the current version with the field absent", () => {
    const corpus = join(
      import.meta.dirname,
      "fixtures",
      "save-corpus",
      CURRENT_COMPATIBILITY_VERSION,
    );
    const loaded = unwrapSuccess(runExit(store.load(corpus)));
    expect("invasionResults" in loaded.state.snapshot.wars).toBe(false);
  });

  it("refuses a malformed, unknown-outcome or over-keyed result", () => {
    for (const bad of [
      { ...RESULT, warId: "" },
      { ...RESULT, outcome: "CONQUERED" },
      { ...RESULT, extra: "x" },
      { warId: "war_1" },
      "not-an-object",
    ]) {
      store.save(state([RESULT]), tmpDir);
      tamper((wars) => {
        wars["invasionResults"] = [bad];
      });
      expectFailureTag(runExit(store.load(tmpDir)), "PERSISTENCE_CORRUPT_SAVE");
    }
  });
});
