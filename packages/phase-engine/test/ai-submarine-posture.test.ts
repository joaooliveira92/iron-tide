import {
  SUBMARINE_POLICY_DORMANT,
  submarinePolicyOf,
  type CampaignSnapshot,
} from "@bluewave/campaign";
import type { WarDeclarationRules } from "@bluewave/content-schema";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";
import { MonthExecutor } from "../src/index.js";
import { TRADE_RULES, tradeDesign, tradeShip, tradeSnapshot } from "./fixtures/trade-protection.js";

const WAR_RULES: WarDeclarationRules = {
  sectionVersion: 1,
  tensionThreshold: 5,
  minimumNavalStrengthRatioBp: 5000,
  provenance: TRADE_RULES.provenance,
};

const SUBMARINE_RULES: typeof TRADE_RULES = {
  ...TRADE_RULES,
  submarineThreat: {
    hullType: "submarine",
    quotaPerBoatBp: 10_000,
    attackBp: 0,
    lossPerHitBp: 500,
    blockadeReductionBp: 5000,
    unrestricted: { chanceMultiplierBp: 20_000, incidentBp: 0 },
  },
};

const DESIGNS = [tradeDesign("d-dd", "destroyer"), tradeDesign("d-ss", "submarine")];

function scenario(fraSubmarines: number): CampaignSnapshot {
  return tradeSnapshot({
    gbrShips: [tradeShip("gbr-dd", "d-dd")],
    designs: DESIGNS,
    fra: {
      fleets: [
        {
          id: "fleet-FRA",
          nationId: "FRA",
          name: "FRA",
          locationAreaId: "a-2",
          ships: Array.from({ length: fraSubmarines }, (_, i) =>
            tradeShip(`fra-ss-${i}`, "d-ss", { locationAreaId: "a-2" }, "FRA"),
          ),
        },
      ],
    },
  });
}

function run(from: CampaignSnapshot) {
  const collector = new DiagnosticCollector();
  const result = new MonthExecutor().execute(
    from,
    [],
    "ai-submarine-posture",
    collector,
    undefined,
    {
      playerNationId: "GBR",
      tradeProtection: SUBMARINE_RULES,
      warDeclaration: WAR_RULES,
    },
  );
  return Object.assign(result, { collector });
}

const fraPolicy = (s: CampaignSnapshot) => submarinePolicyOf(s.nations.get("FRA")!);

describe("#1192: the AI's submarine posture reaches the campaign snapshot", () => {
  it("applies an AI-chosen unrestricted policy when the enemy's commerce is exposed", () => {
    const result = run(scenario(1));
    expect(fraPolicy(result.finalSnapshot)).toBe("UNRESTRICTED");
    expect(result.collector.errors).toEqual([]);
  });

  it("raises no dormant-policy error when the AI's preferred block is not authored (#1209)", () => {
    const { unrestricted: _dropped, ...threat } = SUBMARINE_RULES.submarineThreat!;
    const fleetOnly: typeof TRADE_RULES = {
      ...SUBMARINE_RULES,
      submarineThreat: { ...threat, fleetSupport: { chanceMultiplierBp: 4000 } },
    };
    const collector = new DiagnosticCollector();
    const result = new MonthExecutor().execute(
      scenario(1),
      [],
      "ai-submarine-posture",
      collector,
      undefined,
      { playerNationId: "GBR", tradeProtection: fleetOnly, warDeclaration: WAR_RULES },
    );
    expect(fraPolicy(result.finalSnapshot)).toBe("PRIZE_RULES");
    expect(collector.all.map((d) => d.code)).not.toContain(SUBMARINE_POLICY_DORMANT);
    expect(collector.errors).toEqual([]);
  });

  it("leaves the policy unchanged when the AI has no submarine", () => {
    const result = run(scenario(0));
    expect(fraPolicy(result.finalSnapshot)).toBe("PRIZE_RULES");
    expect(result.collector.errors).toEqual([]);
  });

  it("surfaces the posture explanation tree on the month result (#1209)", () => {
    const result = run(scenario(1));
    expect(result.aiExplanations).toHaveLength(1);
    const [record] = result.aiExplanations ?? [];
    expect(record?.nationId).toBe("FRA");
    expect(record?.campaignMonth).toBe("1880-06");
    expect(record?.tree.formulaId).toBe("ai_submarine_posture");
    expect(record?.tree.inputs["reason"]).toBe("ENEMY_COMMERCE_EXPOSED");
  });

  it("keeps the explanations out of the event ledger and the snapshot (#1209)", () => {
    const withTree = run(scenario(1));
    const events = withTree.eventLedger.all.map((event) => event.eventType);
    expect(events.some((type) => type.includes("Posture") || type.includes("Explanation"))).toBe(
      false,
    );
  });

  it("reports no explanations when the AI has no posture to decide (#1209)", () => {
    const collector = new DiagnosticCollector();
    const result = new MonthExecutor().execute(
      scenario(1),
      [],
      "ai-submarine-posture",
      collector,
      undefined,
      { playerNationId: "GBR", tradeProtection: TRADE_RULES, warDeclaration: WAR_RULES },
    );
    expect(result.aiExplanations ?? []).toEqual([]);
  });

  it("is identical across two runs of the same seed", () => {
    expect(run(scenario(1)).finalSnapshot).toEqual(run(scenario(1)).finalSnapshot);
  });
});
