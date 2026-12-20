import type {
  ActiveTreaty,
  CampaignSnapshot,
  ConstructionProject,
  NationState,
  WarState,
} from "@bluewave/campaign";
import type { ArmsTreatyRules } from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { FIXTURE_PRESTIGE_RULES } from "@bluewave/test-support";
import { describe, expect, it } from "vite-plus/test";
import type { CommandBody } from "@bluewave/commands";
import { MonthExecutor } from "../src/index.js";
import { tradeEnvelope } from "./fixtures/trade-protection.js";

const RULES: ArmsTreatyRules = {
  sectionVersion: 1,
  conference: { firstYear: 1906, tensionFloor: 3, chanceBp: 10_000 },
  durationMonths: 120,
  classes: [
    { id: "capital", hullTypes: ["battleship"], maxDisplacementTonnes: 35_000, maxCaliberMm: 406 },
  ],
  quota: { headroomBp: 11_000, floorTonnes: 10_000 },
  salvageBp: 5_000,
  cheating: {
    displacementBp: 1_000,
    forbiddenGovernments: ["liberal_democracy"],
    detectionBp: 10_000,
    scandalTension: 3,
    scandalPrestige: 2,
  },
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "PROVISIONAL test fixture",
  },
};

function design(id: string, nationId: string, tonnes: number) {
  return {
    designVersionId: id,
    designFamilyId: id,
    className: id,
    nationId,
    hullType: "battleship",
    normalizedDisplacementKg: SafeInt(tonnes * 1000),
    mainGunsCaliber: SafeInt(380_000),
  } as never;
}

function project(id: string, designVersionId: string, startedAt: string): ConstructionProject {
  return {
    id,
    type: "ship",
    projectType: "NEW_CONSTRUCTION",
    targetId: designVersionId,
    designVersionId,
    totalWork: SafeInt(1000),
    completedWork: SafeInt(400),
    paidWork: SafeInt(400),
    status: "ACTIVE",
    startedAt,
  };
}

function nation(
  id: string,
  government: "liberal_democracy" | "autocratic",
  projects: ConstructionProject[],
): NationState {
  return {
    prestige: SafeInt(50),
    id,
    name: id,
    tag: id,
    governmentType: government,
    treasury: SafeInt(1000),
    income: SafeInt(100),
    expenses: SafeInt(50),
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
    constructionProjects: projects,
    isPlayable: id === "GBR",
    isAI: id !== "GBR",
  };
}

const NO_WARS: WarState = {
  wars: [],
  battles: [],
  participantMemberships: [],
  blockadeState: [],
  battleManifests: [],
};

function treaty(patch: Partial<ActiveTreaty> = {}): ActiveTreaty {
  return {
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
      detectionBp: 10_000,
      scandalTension: 3,
      scandalPrestige: 2,
    },
    salvageBp: 5_000,
    covertDesignIds: [],
    exposedNationIds: [],
    ...patch,
  };
}

function snapshot(
  startYear: number,
  turn: number,
  active: ActiveTreaty | undefined,
  wars: WarState = NO_WARS,
): CampaignSnapshot {
  return {
    prestigeRules: FIXTURE_PRESTIGE_RULES,
    version: "0.1.0",
    turnNumber: SafeInt(turn),
    campaignId: "arms-treaty",
    startYear,
    startMonth: 1,
    strategicWeather: [],
    slots: [
      { nationId: "GBR", type: "playable" },
      { nationId: "FRA", type: "ai" },
    ],
    world: { areas: [], routes: [], ports: [] },
    nations: new Map([
      [
        "GBR",
        nation("GBR", "liberal_democracy", [
          project("p-big", "gbr-big", "1905-10"),
          project("p-ok", "gbr-ok", "1905-10"),
        ]),
      ],
      ["FRA", nation("FRA", "autocratic", [project("p-fra", "fra-big", "1906-02")])],
    ]),
    wars,
    politics: {
      relations: [
        {
          nationA: "FRA",
          nationB: "GBR",
          relation: "neutral",
          tension: 5,
          nap: false,
          since: "1880-01",
        },
      ],
      shells: {},
      ...(active === undefined ? {} : { activeTreaty: active }),
    },
    intelligence: { shells: {} },
    designs: new Map([
      ["gbr-big", design("gbr-big", "GBR", 40_000)],
      ["gbr-ok", design("gbr-ok", "GBR", 30_000)],
      ["fra-big", design("fra-big", "FRA", 38_000)],
    ]),
    designFamilies: new Map(),
    rulesetVersion: "0.1.0",
    compatibilityVersion: "0.1.0",
  };
}

function run(snap: CampaignSnapshot, rules: ArmsTreatyRules | null = RULES) {
  return new MonthExecutor().execute(
    snap,
    [],
    "arms-treaty-seed",
    new DiagnosticCollector(),
    undefined,
    rules === null ? { playerNationId: "GBR" } : { playerNationId: "GBR", armsTreaty: rules },
  );
}

const kinds = (result: ReturnType<typeof run>) => result.eventLedger.all.map((e) => e.body.kind);
const treatyDraws = (result: ReturnType<typeof run>) =>
  result.randomLedger.all.filter((d) => d.streamId.startsWith("arms_treaty"));

describe("#398: the monthly arms treaty step", () => {
  it("holds no conference before the first year and draws nothing", () => {
    const result = run(snapshot(1905, 5, undefined));
    expect(result.finalSnapshot.politics.activeTreaty).toBeUndefined();
    expect(treatyDraws(result)).toEqual([]);
  });

  it("is inert without the ruleset section", () => {
    const result = run(snapshot(1906, 2, undefined), null);
    expect(result.finalSnapshot.politics.activeTreaty).toBeUndefined();
    expect(treatyDraws(result)).toEqual([]);
  });

  it("ratifies, cancels over-cap builds with half salvage and keeps the rest", () => {
    const result = run(snapshot(1906, 2, undefined));
    const active = result.finalSnapshot.politics.activeTreaty;
    expect(active?.status).toBe("ACTIVE");
    expect(active?.signedMonth).toBe("1906-03");
    expect(active?.expiresMonth).toBe("1916-03");
    const gbr = result.finalSnapshot.nations.get("GBR")!;
    expect(gbr.constructionProjects.find((p) => p.id === "p-big")?.status).toBe("CANCELLED");
    expect(gbr.constructionProjects.find((p) => p.id === "p-ok")?.status).not.toBe("CANCELLED");
    const cancelled = result.eventLedger.all.filter(
      (e) => e.body.kind === "ConstructionProjectCancelled",
    );
    expect(cancelled.map((e) => (e.body as { projectId: string }).projectId).sort()).toEqual([
      "p-big",
      "p-fra",
    ]);
    for (const event of cancelled) {
      const body = event.body as { refundedAmount: number; lostAmount: number; reason: string };
      expect(body.reason).toBe("ARMS_TREATY_RATIFIED");
      expect(body.refundedAmount).toBe(Math.floor((body.refundedAmount + body.lostAmount) / 2));
      expect(body.refundedAmount).toBeGreaterThan(0);
    }
    expect(kinds(result)).toContain("TreatyRatified");
    expect(treatyDraws(result).map((d) => d.outcome)).toContain("CONFERENCE_HELD");
  });

  it("exposes a covert breach with tension, prestige and no further allowance", () => {
    const result = run(snapshot(1906, 4, treaty()));
    const active = result.finalSnapshot.politics.activeTreaty;
    expect(active?.covertDesignIds).toEqual(["fra-big"]);
    expect(active?.exposedNationIds).toEqual(["FRA"]);
    const relation = result.finalSnapshot.politics.relations[0]!;
    expect(relation.tension).toBeGreaterThanOrEqual(8);
    expect(Number(result.finalSnapshot.nations.get("FRA")!.prestige)).toBe(48);
    expect(kinds(result)).toContain("TreatyBreachExposed");
  });

  it("never exposes a nation without covert designs", () => {
    const quiet = snapshot(1906, 4, treaty());
    const fra = quiet.nations.get("FRA")!;
    quiet.nations.set("FRA", { ...fra, constructionProjects: [] });
    const result = run(quiet);
    expect(treatyDraws(result)).toEqual([]);
    expect(result.finalSnapshot.politics.activeTreaty?.exposedNationIds).toEqual([]);
  });

  it("expires after its duration and raises the rearmament alert", () => {
    const result = run(snapshot(1906, 4, treaty({ expiresMonth: "1906-05" })));
    const active = result.finalSnapshot.politics.activeTreaty;
    expect(active).toMatchObject({ status: "ENDED", endReason: "EXPIRED" });
    const ended = result.eventLedger.all.find((e) => e.body.kind === "TreatyEnded");
    expect(ended?.body).toMatchObject({ reason: "EXPIRED", rearmamentAlert: true });
  });

  it("dissolves early when a war breaks out between signatories", () => {
    const wars: WarState = {
      ...NO_WARS,
      wars: [
        {
          id: "w1",
          attackerSideId: "a",
          defenderSideId: "d",
          attackerSideMembers: ["FRA"],
          defenderSideMembers: ["GBR"],
          attackerWarScore: 0,
          defenderWarScore: 0,
          attackerId: "FRA",
          defenderId: "GBR",
          startDate: "1906-05",
          status: "ACTIVE",
        },
      ],
    };
    const result = run(snapshot(1906, 4, treaty(), wars));
    expect(result.finalSnapshot.politics.activeTreaty).toMatchObject({
      status: "ENDED",
      endReason: "WAR",
    });
  });
});

describe("#398: repudiation", () => {
  function repudiate(nationId: string, active: ActiveTreaty | undefined, rules = RULES) {
    const from = snapshot(1906, 4, active);
    const collector = new DiagnosticCollector();
    const body = { type: "RepudiateTreaty", nationId } as CommandBody;
    const result = new MonthExecutor().execute(
      from,
      [tradeEnvelope(body, from)],
      "arms-treaty-seed",
      collector,
      undefined,
      { playerNationId: "GBR", armsTreaty: rules },
    );
    return { result, codes: collector.all.map((d) => d.code as string) };
  }

  it("ends the treaty at a signatory's command and raises the rearmament alert", () => {
    const quiet = treaty({ cheating: { ...treaty().cheating, detectionBp: 0 } });
    const { result, codes } = repudiate("GBR", quiet);
    expect(codes.filter((code) => code.startsWith("TREATY"))).toEqual([]);
    expect(result.finalSnapshot.politics.activeTreaty).toMatchObject({
      status: "ENDED",
      endReason: "REPUDIATED",
    });
    const ended = result.eventLedger.all.find((e) => e.body.kind === "TreatyEnded");
    expect(ended?.body).toMatchObject({ reason: "REPUDIATED", rearmamentAlert: true });
  });

  it("refuses with a typed code when no treaty is in force or the nation is not a signatory", () => {
    expect(repudiate("GBR", undefined).codes).toContain("TREATY_NOT_ACTIVE");
    expect(repudiate("GBR", treaty({ signatories: ["FRA"] })).codes).toContain(
      "TREATY_NOT_SIGNATORY",
    );
  });
});
