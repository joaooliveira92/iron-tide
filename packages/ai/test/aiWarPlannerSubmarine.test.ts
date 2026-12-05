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

function withWars(
  wars: readonly { status: string; attackerId: string; defenderId: string }[],
  extraNations: readonly (readonly [string, unknown])[] = [],
): CampaignSnapshot {
  return {
    ...snapshot,
    wars: {
      wars: wars.map((war) => ({
        ...war,
        attackerSideMembers: [war.attackerId],
        defenderSideMembers: [war.defenderId],
      })),
    },
    nations: new Map([...snapshot.nations, ...extraNations]),
  } as never as CampaignSnapshot;
}

const DEU = ["DEU", { id: "DEU", baseResources: 1000, fleets: [] }] as const;

function run(from: CampaignSnapshot = snapshot) {
  const generator = new AiCommandGenerator({
    campaignId: "c",
    turnNumber: 1 as never,
    expectedSnapshotHash: "a".repeat(64),
  });
  const lifecycle = { process: () => ({ type: "success" }) } as never as CommandLifecycle;
  return planWar(
    generator,
    from,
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

  it("reads a war against another AI as engaged (#1209)", () => {
    const plan = run(withWars([{ status: "ACTIVE", attackerId: "FRA", defenderId: "DEU" }], [DEU]));
    expect(plan.accepted.map((envelope) => envelope.body)).toContainEqual({
      type: "SetSubmarinePolicy",
      nationId: "FRA",
      policy: "UNRESTRICTED",
    });
    expect(plan.explanations).toHaveLength(1);
    expect(plan.explanations[0]?.inputs["enemyId"]).toBe("DEU");
    expect(plan.explanations[0]?.inputs["reason"]).toBe("ENEMY_COMMERCE_EXPOSED");
  });

  it("counts a war the AI defends against another AI", () => {
    const plan = run(withWars([{ status: "ACTIVE", attackerId: "DEU", defenderId: "FRA" }], [DEU]));
    expect(plan.explanations[0]?.inputs["reason"]).toBe("ENEMY_COMMERCE_EXPOSED");
  });

  it("ignores wars that are over", () => {
    const plan = run(withWars([{ status: "ENDED", attackerId: "FRA", defenderId: "DEU" }], [DEU]));
    expect(plan.explanations[0]?.inputs["reason"]).toBe("NOT_AT_WAR");
  });

  it("submits one policy across several enemies, ties by enemy id", () => {
    const quota = ["AAA", { id: "AAA", baseResources: 0, fleets: [] }] as const;
    const plan = run(
      withWars(
        [
          { status: "ACTIVE", attackerId: "FRA", defenderId: "AAA" },
          { status: "ACTIVE", attackerId: "FRA", defenderId: "DEU" },
        ],
        [quota, DEU],
      ),
    );
    expect(plan.explanations).toHaveLength(1);
    expect(plan.explanations[0]?.inputs["enemyId"]).toBe("AAA");
    expect(plan.accepted).toHaveLength(1);
  });

  it("is byte-identical across repeated planning", () => {
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });
});
