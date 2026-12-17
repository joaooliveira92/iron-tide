import type { CampaignSnapshot } from "@bluewave/campaign";
import { AI_WAR_EXHAUSTION_MONTHS, campaignMonthId } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor } from "@bluewave/phase-engine";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";
import { fleetManagementOptions } from "../src/replay-corpus/corpus.js";

const SEED = "production-ai-war-exhaustion";
const MONTHS = 60;

const { state } = compileProductionCampaign();

const allAi: CampaignSnapshot = {
  ...state.snapshot,
  slots: [...state.snapshot.slots].map((slot) => ({ ...slot, type: "ai" })),
};

const monthIndex = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;

function run(from: CampaignSnapshot): CampaignSnapshot {
  let snapshot = from;
  for (let month = 1; month <= MONTHS; month += 1) {
    const result = new MonthExecutor().execute(
      snapshot,
      [],
      `${SEED}-${String(month)}`,
      new DiagnosticCollector(),
      undefined,
      fleetManagementOptions(),
    );
    snapshot = {
      ...result.finalSnapshot,
      turnNumber: SafeInt.add(result.finalSnapshot.turnNumber, SafeInt.ONE),
    };
  }
  return snapshot;
}

describe("AI-versus-AI war exhaustion (#1021)", () => {
  const final = run(allAi);
  const now = monthIndex(
    campaignMonthId(final.startYear, final.startMonth, final.turnNumber as number),
  );

  it("opens wars during the run", () => {
    expect(final.wars.wars.length).toBeGreaterThan(0);
  });

  it("leaves no scoreless AI war open past the exhaustion window", () => {
    const stale = final.wars.wars.filter(
      (w) =>
        w.status !== "ENDED" &&
        w.attackerWarScore === 0 &&
        w.defenderWarScore === 0 &&
        now - monthIndex(w.startDate) > AI_WAR_EXHAUSTION_MONTHS,
    );
    expect(stale.map((w) => `${w.attackerId}>${w.defenderId}`)).toEqual([]);
  });

  it("ends exhausted wars with an end date", () => {
    const ended = final.wars.wars.filter((w) => w.status === "ENDED");
    expect(ended.length).toBeGreaterThan(0);
    for (const war of ended) expect(war.endDate).toBeDefined();
  });
});
