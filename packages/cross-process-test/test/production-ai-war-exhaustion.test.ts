import type { CampaignSnapshot } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";
import { advance } from "../src/replay-corpus/corpus.js";

const SEED = "production-ai-war-exhaustion";
const MONTHS = 90;
const EXHAUSTION_MONTHS = 24;

const { state } = compileProductionCampaign();

const allAi: CampaignSnapshot = {
  ...state.snapshot,
  slots: [...state.snapshot.slots].map((slot) => ({ ...slot, type: "ai" })),
};

function run(from: CampaignSnapshot, months: number): CampaignSnapshot[] {
  const history: CampaignSnapshot[] = [];
  let snapshot = from;
  for (let month = 1; month <= months; month += 1) {
    const advanced = advance(snapshot, SEED);
    expect(advanced.result.success).toBe(true);
    snapshot = advanced.next;
    history.push(snapshot);
  }
  return history;
}

function openWars(snapshot: CampaignSnapshot): string[] {
  return snapshot.wars.wars
    .filter((w) => w.status !== "ENDED")
    .map((w) => `${w.attackerId}>${w.defenderId}`);
}

describe("AI-versus-AI war exhaustion on production 1880 (#1021)", () => {
  const history = run(allAi, MONTHS);
  const final = history[MONTHS - 1]!;

  it("leaves neither stalemated war open at month 90", () => {
    const open = openWars(final);
    expect(open).not.toContain("france>germany");
    expect(open).not.toContain("russia>ottoman_empire");
  });

  it("ends a war in white peace once its score has been still for the exhaustion window", () => {
    const first = history.find((snapshot) =>
      snapshot.wars.wars.some((w) => w.id === "war_france_germany_1880-01" && w.status === "ENDED"),
    );
    expect(first).toBeDefined();
    const war = first!.wars.wars.find((w) => w.id === "war_france_germany_1880-01")!;
    expect(war.endDate).toBeDefined();
    const index = history.indexOf(first!);
    const before = history[index - EXHAUSTION_MONTHS]!.wars.wars.find(
      (w) => w.id === "war_france_germany_1880-01",
    )!;
    expect(before.attackerWarScore).toBe(war.attackerWarScore);
    expect(before.defenderWarScore).toBe(war.defenderWarScore);
    expect(Number(first!.turnNumber)).toBeGreaterThanOrEqual(EXHAUSTION_MONTHS);
  });

  it("is deterministic", () => {
    expect(openWars(run(allAi, MONTHS)[MONTHS - 1]!)).toEqual(openWars(final));
  });
});
