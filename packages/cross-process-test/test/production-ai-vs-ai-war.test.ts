import type { CampaignSnapshot } from "@bluewave/campaign";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor } from "@bluewave/phase-engine";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";
import { fleetManagementOptions } from "../src/replay-corpus/corpus.js";

const SEED = "production-ai-vs-ai-war";
const MONTH_BUDGET = 24;

const { state } = compileProductionCampaign();

const allAi: CampaignSnapshot = {
  ...state.snapshot,
  slots: [...state.snapshot.slots].map((slot) => ({ ...slot, type: "ai" })),
};

interface Run {
  readonly wars: readonly string[];
  readonly hash: string;
}

function run(from: CampaignSnapshot): Run {
  let snapshot = from;
  for (let month = 1; month <= MONTH_BUDGET; month += 1) {
    snapshot = new MonthExecutor().execute(
      snapshot,
      [],
      `${SEED}-${String(month)}`,
      new DiagnosticCollector(),
      undefined,
      fleetManagementOptions(),
    ).finalSnapshot;
  }
  return {
    wars: snapshot.wars.wars.map((w) => `${w.attackerId}>${w.defenderId}:${w.status}`),
    hash: sha256Hex(canonicalSerialize(snapshot.wars.wars)),
  };
}

describe("AI-versus-AI war planning with no player (#1218)", () => {
  const first = run(allAi);

  it("lets AI nations declare on each other when no player exists", () => {
    expect(first.wars.length).toBeGreaterThan(0);
  });

  it("opens at most one war per nation pair", () => {
    const pairs = first.wars.map((war) => {
      const [attacker, rest] = war.split(">");
      const defender = (rest ?? "").split(":")[0] ?? "";
      return [attacker, defender].sort().join("|");
    });
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("is identical for the same seed", () => {
    expect(run(allAi)).toEqual(first);
  });

  it("is independent of slot iteration order", () => {
    const reversed: CampaignSnapshot = { ...allAi, slots: [...allAi.slots].reverse() };
    expect([...run(reversed).wars].sort()).toEqual([...first.wars].sort());
  });
});
