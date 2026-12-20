import type { ActiveTreaty, CampaignSnapshot, NationState } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { describe, expect, it } from "vite-plus/test";
import { resolveOrderTargets } from "../src/constructionOrder.js";

const TREATY: ActiveTreaty = {
  version: 1,
  status: "ACTIVE",
  signedMonth: "1906-01",
  expiresMonth: "1916-01",
  signatories: ["FRA", "GBR"],
  classes: [
    {
      id: "capital",
      hullTypes: ["battleship"],
      maxDisplacementKg: 35_000_000,
      maxCaliberUm: 406_000,
    },
  ],
  quotasKg: { FRA: 500_000_000, GBR: 500_000_000 },
  cheating: {
    displacementBp: 1_000,
    forbiddenGovernments: ["liberal_democracy"],
    detectionBp: 600,
    scandalTension: 3,
    scandalPrestige: 2,
  },
  salvageBp: 5_000,
  covertDesignIds: [],
  exposedNationIds: [],
};

function design(id: string, nationId: string, tonnes: number, caliberMm: number) {
  return {
    designVersionId: id,
    nationId,
    hullType: "battleship",
    normalizedDisplacementKg: SafeInt(tonnes * 1000),
    mainGunsCaliber: SafeInt(caliberMm * 1000),
  } as never;
}

function nation(id: string, governmentType: "liberal_democracy" | "autocratic"): NationState {
  return {
    id,
    governmentType,
    fleets: [],
    constructionProjects: [],
  } as never;
}

function snapshot(treaty: ActiveTreaty | undefined): CampaignSnapshot {
  return {
    nations: new Map([
      ["GBR", nation("GBR", "liberal_democracy")],
      ["FRA", nation("FRA", "autocratic")],
    ]),
    designs: new Map([
      ["gbr-legal", design("gbr-legal", "GBR", 30_000, 380)],
      ["gbr-heavy", design("gbr-heavy", "GBR", 38_000, 380)],
      ["gbr-gun", design("gbr-gun", "GBR", 30_000, 430)],
      ["fra-heavy", design("fra-heavy", "FRA", 38_000, 380)],
      ["fra-gun", design("fra-gun", "FRA", 30_000, 430)],
    ]),
    politics: {
      relations: [],
      shells: {},
      ...(treaty === undefined ? {} : { activeTreaty: treaty }),
    },
  } as never;
}

describe("#398: construction orders under a treaty", () => {
  it("accepts a compliant order", () => {
    expect(resolveOrderTargets(snapshot(TREATY), "GBR", "gbr-legal").ok).toBe(true);
  });

  it("rejects over-cap displacement for a liberal democracy with a typed reason", () => {
    const result = resolveOrderTargets(snapshot(TREATY), "GBR", "gbr-heavy");
    expect(result).toMatchObject({ ok: false, reason: "TREATY_DISPLACEMENT_EXCEEDED" });
  });

  it("lets an autocracy exceed displacement by 10 percent but never calibre", () => {
    expect(resolveOrderTargets(snapshot(TREATY), "FRA", "fra-heavy").ok).toBe(true);
    expect(resolveOrderTargets(snapshot(TREATY), "FRA", "fra-gun")).toMatchObject({
      ok: false,
      reason: "TREATY_CALIBER_EXCEEDED",
    });
  });

  it("rejects an order past the fleet tonnage quota", () => {
    const tight = { ...TREATY, quotasKg: { GBR: 20_000_000, FRA: 20_000_000 } };
    expect(resolveOrderTargets(snapshot(tight), "GBR", "gbr-legal")).toMatchObject({
      ok: false,
      reason: "TREATY_QUOTA_EXCEEDED",
    });
  });

  it("places no limit on a snapshot view that carries no politics", () => {
    const view = { ...snapshot(TREATY), politics: undefined } as never;
    expect(resolveOrderTargets(view, "GBR", "gbr-heavy").ok).toBe(true);
  });

  it("places no limit without a treaty or after it ended", () => {
    expect(resolveOrderTargets(snapshot(undefined), "GBR", "gbr-heavy").ok).toBe(true);
    const ended = { ...TREATY, status: "ENDED" as const, endReason: "WAR" as const };
    expect(resolveOrderTargets(snapshot(ended), "GBR", "gbr-heavy").ok).toBe(true);
  });
});
