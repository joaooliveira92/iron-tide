import type { CampaignSlot, CampaignSnapshot, TradeProtectionRules } from "@bluewave/campaign";
import type { CommandIdempotencyMap, CommandLifecycle } from "@bluewave/commands";
import type { WarDeclarationRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import { AiCommandGenerator } from "../src/aiCommandGenerator";
import { planWar } from "../src/aiWarPlanner";

const TRADE: TradeProtectionRules = {
  fleetShareBp: 5000,
  resourcesPerRequiredShip: 100,
  contributingHullTypes: ["destroyer"],
  raiderHullTypes: [],
  amcHullType: "amc",
  amcMinSpeedUms: 1,
  raiderHitBp: 1,
  shortfallAmplifyBp: 1,
  lossPerHitBp: 1,
  pressureChanceBp: 1,
  pressureLossBp: 1,
  recoveryBpPerMonth: 1,
  revenueSensitivityBp: 1,
  unrestThresholdBp: 1,
  unrestCadenceMonths: 1,
  unrestStep: 1,
  submarineThreat: {
    hullType: "submarine",
    quotaPerBoatBp: 10_000,
    attackBp: 1000,
    lossPerHitBp: 500,
    blockadeReductionBp: 5000,
    unrestricted: { chanceMultiplierBp: 20_000, incidentBp: 2000 },
  },
};

const snapshot = {
  campaignId: "c",
  turnNumber: 1,
  wars: {
    wars: [{ status: "ACTIVE", attackerId: "FRA", defenderId: "GBR" }],
  },
  nations: new Map([
    [
      "FRA",
      {
        id: "FRA",
        baseResources: 0,
        fleets: [
          {
            id: "f",
            ships: [
              {
                id: "s",
                designVersionId: "sub",
                readiness: "ACTIVE",
                isUnderConstruction: false,
              },
            ],
          },
        ],
      },
    ],
    ["GBR", { id: "GBR", baseResources: 1000, fleets: [] }],
  ]),
  designs: new Map([["sub", { hullType: "submarine", normalizedSpeedUms: 1 }]]),
  politics: { relations: [], shells: {} },
} as never as CampaignSnapshot;

function run() {
  const generator = new AiCommandGenerator({
    campaignId: "c",
    turnNumber: 1 as never,
    expectedSnapshotHash: "a".repeat(64),
  });
  const lifecycle = { process: () => ({ type: "success" }) } as never as CommandLifecycle;
  return planWar(
    generator,
    snapshot,
    lifecycle,
    {} as CampaignSlot,
    new Map() as never as CommandIdempotencyMap,
    "FRA",
    {
      rules: {} as WarDeclarationRules,
      tradeProtection: TRADE,
      playerNationId: "GBR",
    },
  );
}

describe("planWar submarine posture (#1192)", () => {
  it("submits SetSubmarinePolicy and records its explanation tree", () => {
    const plan = run();
    const bodies = plan.accepted.map((envelope) => envelope.body);
    expect(bodies).toContainEqual({
      type: "SetSubmarinePolicy",
      nationId: "FRA",
      policy: "UNRESTRICTED",
    });
    expect(plan.explanations).toHaveLength(1);
    expect(plan.explanations[0]?.inputs["reason"]).toBe("ENEMY_COMMERCE_EXPOSED");
  });

  it("is byte-identical across repeated planning", () => {
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });
});
