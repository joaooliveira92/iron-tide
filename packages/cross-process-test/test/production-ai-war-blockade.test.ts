import { decideWarBlockades } from "@bluewave/ai";
import type { CampaignSnapshot } from "@bluewave/campaign";
import { warDeclarationFromRulesets } from "@bluewave/content-compiler";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";
import { advance } from "../src/replay-corpus/corpus.js";

const SEED = "production-ai-war-blockade";
const MONTHS = 90;

const { state, bundle } = compileProductionCampaign();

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

describe("AI blockade of an enemy home area on production 1880 (#1023)", () => {
  const history = run(allAi, MONTHS);

  it("establishes a blockade with the blockader's ships in the enemy home area", () => {
    const withBlockade = history.find((snapshot) => snapshot.wars.blockadeState.length > 0);
    expect(withBlockade).toBeDefined();
    const [blockade] = withBlockade!.wars.blockadeState;
    const area = withBlockade!.world.areas.find((a) => a.id === blockade!.areaId);
    expect(area?.controller).toBe(blockade!.blockadedNationId);
  });

  it("lifts the blockades of a war once that war has ended", () => {
    expect(history.some((s) => s.wars.wars.some((w) => w.status === "ENDED"))).toBe(true);
    for (const snapshot of history) {
      const ended = snapshot.wars.wars.filter((w) => w.status === "ENDED");
      for (const war of ended) {
        const pair = new Set([war.attackerId, war.defenderId]);
        const left = snapshot.wars.blockadeState.filter(
          (b) => pair.has(b.blockaderId) && pair.has(b.blockadedNationId),
        );
        const live = snapshot.wars.wars.some(
          (w) => w.status !== "ENDED" && pair.has(w.attackerId) && pair.has(w.defenderId),
        );
        if (!live) expect(left).toEqual([]);
      }
    }
  });

  it("honours the authored minimum ship count", () => {
    const rules = warDeclarationFromRulesets(bundle.rulesets);
    if (rules === undefined || !rules.ok) throw new Error("production warDeclaration missing");
    const minimum = rules.value.blockadeMinimumShips;
    expect(minimum).toBeGreaterThan(0);
    const probe = history.find((snapshot) => snapshot.wars.blockadeState.length > 0)!;
    const [blockade] = probe.wars.blockadeState;
    const ships = probe.nations
      .get(blockade!.blockaderId)!
      .fleets.flatMap((f) => f.ships)
      .filter((s) => !s.isUnderConstruction && s.locationAreaId === blockade!.areaId).length;
    const args = [probe, blockade!.blockaderId, blockade!.blockadedNationId] as const;
    expect(decideWarBlockades(...args, ships + 1)).toEqual([]);
  });

  it("is deterministic", () => {
    expect(run(allAi, MONTHS)[MONTHS - 1]!.wars.blockadeState).toEqual(
      history[MONTHS - 1]!.wars.blockadeState,
    );
  });
});
