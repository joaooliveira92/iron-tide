import { SafeInt } from "@bluewave/contracts";
import { snapshotConcurrencyToken, type CampaignSnapshot } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";
import { CommandLifecycle, type CommandBody, type CommandEnvelope } from "../src/index.js";
import { FIXTURE_PRESTIGE_RULES } from "./prestige-fixture.js";

function snapshot(
  treasury: number,
  technologies: NonNullable<CampaignSnapshot["world"]["technologies"]> = [],
): CampaignSnapshot {
  return {
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    version: "0.1.0",
    turnNumber: SafeInt(1),
    campaignId: "token",
    startYear: 1880,
    startMonth: 1,
    strategicWeather: [],
    slots: [{ nationId: "GBR", type: "playable" }],
    world: { areas: [], routes: [], ports: [], technologies },
    nations: new Map([
      [
        "GBR",
        {
          id: "GBR",
          name: "Great Britain",
          tag: "GBR",
          treasury: SafeInt(treasury),
          income: SafeInt(100),
          expenses: SafeInt(50),
          baseResources: SafeInt(6000),
          navalAppropriationRateBp: SafeInt(2000),
          maintenanceCost: SafeInt(0),
          prestige: SafeInt(20),
          fleets: [],
          divisions: [],
          research: {
            nationId: "GBR",
            technologies: [],
            fieldPriorities: {},
            researchBudget: SafeInt(0),
            activeCandidates: new Map(),
            discoveredTechs: [],
          },
          constructionProjects: [],
          isPlayable: true,
          isAI: false,
        },
      ],
    ]),
    wars: {
      wars: [],
      battles: [],
      participantMemberships: [],
      blockadeState: [],
      battleManifests: [],
    },
    politics: { relations: [], shells: {} },
    intelligence: { shells: {} },
    designs: new Map(),
    designFamilies: new Map(),
    rulesetVersion: "0.1.0",
    compatibilityVersion: "0.1.0",
  };
}

const LATER_TECHNOLOGY = {
  techId: "TECH_1965",
  researchFieldId: "HULL_CONSTRUCTION",
  cost: SafeInt(500),
  discoveryWeight: SafeInt(1),
  prerequisites: [],
  availabilityMonth: SafeInt(1000),
};

function envelopeFor(stamped: CampaignSnapshot): CommandEnvelope<CommandBody> {
  return {
    commandId: "alloc",
    version: "0.1.0",
    expectedSnapshotHash: snapshotConcurrencyToken(stamped),
    idempotencyKey: "ik-alloc",
    timestamp: "test",
    body: {
      type: "SetBudgetAllocation",
      nationId: "GBR",
      appropriationRateBp: SafeInt(3000),
      researchBudget: SafeInt(10),
    },
  };
}

describe("command concurrency token", () => {
  it("accepts an envelope after a static catalogue entry is added", () => {
    const result = new CommandLifecycle().validate(
      envelopeFor(snapshot(1000)),
      snapshot(1000, [LATER_TECHNOLOGY]),
    );
    expect(result.ok).toBe(true);
  });

  it("still rejects an envelope after dynamic state changed", () => {
    const result = new CommandLifecycle().validate(envelopeFor(snapshot(1000)), snapshot(999));
    expect(result.ok).toBe(false);
    if (result.ok || result.outcome.type !== "rejected") return;
    expect(result.outcome.diagnostic.code).toBe("STALE_SNAPSHOT_HASH");
  });

  it("records the token as the rejection snapshot hash", () => {
    const current = snapshot(999, [LATER_TECHNOLOGY]);
    const result = new CommandLifecycle().validate(envelopeFor(snapshot(1000)), current);
    if (result.ok || result.outcome.type !== "rejected") throw new Error("expected rejection");
    expect(result.outcome.snapshotHash).toBe(snapshotConcurrencyToken(current));
  });
});
