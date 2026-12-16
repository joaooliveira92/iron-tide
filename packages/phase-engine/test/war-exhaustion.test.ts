import type { WarDeclaration, WarState } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";

import { planWarExhaustion } from "../src/warExhaustion.js";

function war(id: string, attackerId: string, defenderId: string, score = 0): WarDeclaration {
  return {
    id,
    attackerSideId: `side_${attackerId}`,
    defenderSideId: `side_${defenderId}`,
    attackerSideMembers: [attackerId],
    defenderSideMembers: [defenderId],
    attackerWarScore: score,
    defenderWarScore: 0,
    attackerId,
    defenderId,
    startDate: "1880-01",
    status: "DECLARED_NOT_ACTIVE",
  };
}

function state(wars: WarDeclaration[], stamps?: WarState["warScoreStamps"]): WarState {
  return {
    wars,
    battles: [],
    participantMemberships: [],
    blockadeState: [],
    battleManifests: [],
    ...(stamps === undefined ? {} : { warScoreStamps: stamps }),
  };
}

const stamp = (warId: string, sinceMonth: string, score = 0) => ({
  warId,
  attackerWarScore: score,
  defenderWarScore: 0,
  sinceMonth,
});

describe("planWarExhaustion", () => {
  it("stamps a new war without ending it", () => {
    const plan = planWarExhaustion(state([war("w", "a", "b")]), 24, "1880-01", undefined);
    expect(plan.stamps).toEqual([stamp("w", "1880-01")]);
    expect(plan.exhaustedWarIds).toEqual([]);
  });

  it("keeps the same stamp array while the window is open", () => {
    const stamps = [stamp("w", "1880-01")];
    const plan = planWarExhaustion(state([war("w", "a", "b")], stamps), 24, "1881-12", undefined);
    expect(plan.stamps).toBe(stamps);
    expect(plan.exhaustedWarIds).toEqual([]);
  });

  it("exhausts a war on the month the window closes", () => {
    const plan = planWarExhaustion(
      state([war("w", "a", "b")], [stamp("w", "1880-01")]),
      24,
      "1882-01",
      undefined,
    );
    expect(plan.exhaustedWarIds).toEqual(["w"]);
    expect(plan.stamps).toBeUndefined();
  });

  it("restarts the window when the score moves", () => {
    const plan = planWarExhaustion(
      state([war("w", "a", "b", 5)], [stamp("w", "1880-01")]),
      24,
      "1882-01",
      undefined,
    );
    expect(plan.exhaustedWarIds).toEqual([]);
    expect(plan.stamps).toEqual([stamp("w", "1882-01", 5)]);
  });

  it("never exhausts a war that involves the player", () => {
    const plan = planWarExhaustion(
      state([war("w", "a", "me")], [stamp("w", "1880-01")]),
      24,
      "1890-01",
      "me",
    );
    expect(plan.exhaustedWarIds).toEqual([]);
    expect(plan.stamps).toBeUndefined();
  });

  it("never exhausts a war the player has joined as an ally", () => {
    const joined = { ...war("w", "a", "b"), defenderSideMembers: ["b", "me"] };
    const plan = planWarExhaustion(state([joined], [stamp("w", "1880-01")]), 24, "1890-01", "me");
    expect(plan.exhaustedWarIds).toEqual([]);
    expect(plan.stamps).toBeUndefined();
  });

  it("drops stamps of ended wars", () => {
    const ended = { ...war("w", "a", "b"), status: "ENDED" as const };
    const plan = planWarExhaustion(
      state([ended], [stamp("w", "1880-01")]),
      24,
      "1880-05",
      undefined,
    );
    expect(plan.stamps).toBeUndefined();
  });
});
