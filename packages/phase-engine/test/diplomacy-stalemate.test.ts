import type { CampaignSnapshot, NationState } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { FIXTURE_PRESTIGE_RULES } from "@bluewave/test-support";
import { describe, expect, it } from "vite-plus/test";
import { MonthExecutor } from "../src/index.js";

const IDS = ["GBR", "FRA", "GER"] as const;

function nation(id: string): NationState {
  return {
    prestige: SafeInt(20),
    id,
    name: id,
    tag: id,
    treasury: SafeInt(10000),
    income: SafeInt(0),
    expenses: SafeInt(0),
    baseResources: SafeInt(0),
    navalAppropriationRateBp: SafeInt(2000),
    maintenanceCost: SafeInt(0),
    fleets: [],
    divisions: [],
    research: {
      nationId: id,
      technologies: [],
      fieldPriorities: {},
      researchBudget: SafeInt(0),
      activeCandidates: new Map(),
      discoveredTechs: [],
    },
    constructionProjects: [],
    isPlayable: id === "GBR",
    isAI: id !== "GBR",
  };
}

function relations(): CampaignSnapshot["politics"]["relations"] {
  const out: CampaignSnapshot["politics"]["relations"] = [];
  for (let i = 0; i < IDS.length; i++) {
    for (let j = i + 1; j < IDS.length; j++) {
      out.push({
        nationA: IDS[i]!,
        nationB: IDS[j]!,
        relation: "neutral",
        tension: 5,
        nap: false,
        since: "1880-01",
      });
    }
  }
  return out;
}

function stalemate(
  turn: number,
  attackerId: string,
  defenderId: string,
  attackerWarScore = 0,
): CampaignSnapshot {
  const war: CampaignSnapshot["wars"]["wars"][number] = {
    id: "war-1",
    attackerSideId: "side-a",
    defenderSideId: "side-d",
    attackerSideMembers: [attackerId],
    defenderSideMembers: [defenderId],
    attackerWarScore,
    defenderWarScore: 0,
    attackerId,
    defenderId,
    startDate: "1880-01",
    status: "ACTIVE",
  };
  return {
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    version: "0.1.0",
    turnNumber: SafeInt(turn),
    campaignId: "stalemate",
    startYear: 1880,
    startMonth: 1,
    strategicWeather: [],
    slots: IDS.map((nationId) => ({
      nationId,
      type: nationId === "GBR" ? ("playable" as const) : ("ai" as const),
    })),
    world: { areas: [], routes: [], ports: [] },
    nations: new Map(IDS.map((id) => [id, nation(id)])),
    wars: {
      wars: [war],
      battles: [],
      participantMemberships: [attackerId, defenderId].map((nationId) => ({
        warId: "war-1",
        nationId,
        sideId: nationId === attackerId ? "side-a" : "side-d",
        entryMonth: "1880-01",
        status: "ACTIVE" as const,
        nationalContributionPoints: 0,
      })),
      blockadeState: [],
      battleManifests: [],
    },
    politics: { relations: relations(), shells: {} },
    intelligence: { shells: {} },
    designs: new Map(),
    designFamilies: new Map(),
    rulesetVersion: "0.1.0",
    compatibilityVersion: "0.1.0",
  };
}

function run(snapshot: CampaignSnapshot): CampaignSnapshot {
  return new MonthExecutor().execute(snapshot, [], "seed", new DiagnosticCollector(), undefined, {
    playerNationId: "GBR",
  }).finalSnapshot;
}

describe("stalemate white peace for AI wars", () => {
  it("keeps a 0/0 AI war running one month short of the threshold", () => {
    expect(run(stalemate(23, "FRA", "GER")).wars.wars[0]!.status).toBe("ACTIVE");
  });

  it("settles a 0/0 AI war as a white peace 24 months after it starts", () => {
    const after = run(stalemate(24, "FRA", "GER"));
    const war = after.wars.wars[0]!;
    expect(war.status).toBe("ENDED");
    expect(war.endDate).toBe("1882-01");
    expect(
      after.politics.relations.find((r) => r.nationA === "FRA" && r.nationB === "GER"),
    ).toMatchObject({
      relation: "neutral",
      tension: 5,
    });
  });

  it("never settles a war the player fights", () => {
    expect(run(stalemate(40, "GBR", "FRA")).wars.wars[0]!.status).toBe("ACTIVE");
  });

  it("never settles an AI war with a non-zero score", () => {
    expect(run(stalemate(40, "FRA", "GER", 3)).wars.wars[0]!.status).toBe("ACTIVE");
  });
});
