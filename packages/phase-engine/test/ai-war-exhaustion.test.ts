import type { CampaignSnapshot } from "@bluewave/campaign";
import { AI_WAR_EXHAUSTION_MONTHS } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";

import { exhaustedAiWarIds } from "../src/diplomacy.js";

type War = CampaignSnapshot["wars"]["wars"][number];

function war(overrides: Partial<War> & { id: string }): War {
  return {
    attackerId: "a",
    defenderId: "b",
    attackerSideMembers: ["a"],
    defenderSideMembers: ["b"],
    attackerWarScore: 0,
    defenderWarScore: 0,
    startDate: "1880-01",
    status: "DECLARED_NOT_ACTIVE",
    ...overrides,
  } as War;
}

const wars = (list: War[]): CampaignSnapshot["wars"] => ({
  wars: list,
  participantMemberships: [],
  battles: [],
  blockadeState: [],
});

describe("exhaustedAiWarIds", () => {
  it("settles a scoreless AI war once the exhaustion window has elapsed", () => {
    const list = wars([war({ id: "w1" })]);
    expect(AI_WAR_EXHAUSTION_MONTHS).toBe(24);
    expect(exhaustedAiWarIds(list, "1881-12", undefined)).toEqual([]);
    expect(exhaustedAiWarIds(list, "1882-01", undefined)).toEqual(["w1"]);
  });

  it("keeps wars involving the player open", () => {
    const list = wars([war({ id: "w1" })]);
    expect(exhaustedAiWarIds(list, "1885-01", "a")).toEqual([]);
    expect(exhaustedAiWarIds(list, "1885-01", "b")).toEqual([]);
  });

  it("keeps wars with any war score or already ended open or untouched", () => {
    const list = wars([
      war({ id: "scored", attackerWarScore: 2 }),
      war({ id: "ended", status: "ENDED" }),
      war({ id: "active", status: "ACTIVE" }),
    ]);
    expect(exhaustedAiWarIds(list, "1885-01", undefined)).toEqual(["active"]);
  });
});
