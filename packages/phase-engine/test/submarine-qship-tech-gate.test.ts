import type { CampaignSnapshot, NationState, Ship } from "@bluewave/campaign";
import type { TradeProtectionRules } from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  TRADE_RULES,
  gbrShips,
  runTrade,
  tradeDesign,
  tradeShip,
  tradeSnapshot,
} from "./fixtures/trade-protection.js";

const TECH = "q_ship_decoy_tactics";

const baseThreat = {
  hullType: "submarine",
  quotaPerBoatBp: 5000,
  attackBp: 10_000,
  lossPerHitBp: 700,
  blockadeReductionBp: 9999,
  aswEscortReductionBp: 3000,
};

const qShipFields = {
  qShipReductionBp: 5000,
  qShipLoss: { sunkBp: 10_000, revealedBp: 0 },
};

const rules = (threat: object): TradeProtectionRules => ({
  ...TRADE_RULES,
  submarineThreat: { ...baseThreat, ...threat },
});

const gated = rules({ ...qShipFields, qShipTechId: TECH });
const ungated = rules(qShipFields);
const noQShips = rules({});

const DESIGNS = [
  tradeDesign("d-dd", "destroyer"),
  tradeDesign("d-ss", "submarine"),
  tradeDesign("d-amc", "armed_merchant_cruiser", {
    capabilities: [{ kind: "asw_attack", level: 1 }],
  }),
];

const ships = (): { gbr: Ship[]; boats: Ship[] } => ({
  gbr: [
    tradeShip("e1", "d-dd", { stationAssignment: "TRADE_PROTECTION" }),
    tradeShip("q1", "d-amc", { stationAssignment: "TRADE_PROTECTION" }),
  ],
  boats: [tradeShip("s1", "d-ss", {}, "FRA"), tradeShip("s2", "d-ss", {}, "FRA")],
});

const researchWith = (techs: {
  completed: readonly string[];
  discovered: readonly string[];
}): Partial<NationState> => ({
  research: {
    nationId: "GBR",
    technologies: techs.completed.map((techId) => ({
      techId,
      investedPoints: SafeInt(100),
      completed: true,
    })),
    fieldPriorities: {},
    researchBudget: SafeInt(0),
    activeCandidates: new Map(),
    discoveredTechs: [...techs.discovered],
  },
});

const run = (ruleset: TradeProtectionRules, gbr?: Partial<NationState>) => {
  const fleet = ships();
  const snapshot: CampaignSnapshot = tradeSnapshot({
    gbrShips: fleet.gbr,
    frashipsRaiders: fleet.boats,
    designs: DESIGNS,
    fra: { submarinePolicy: "PRIZE_RULES" },
    ...(gbr === undefined ? {} : { gbr }),
  });
  return runTrade(snapshot, [], ruleset);
};

const lossDraws = (result: ReturnType<typeof run>) =>
  result.randomLedger.all.filter((d) => d.reasonCode === "SUBMARINE_QSHIP_LOSS");

describe("#1190: Q-ships are gated behind a technology node", () => {
  it("without the node, behaves exactly as if no Q-ship values were authored", () => {
    const locked = run(gated);
    expect(lossDraws(locked)).toEqual([]);
    expect(gbrShips(locked.finalSnapshot).map((s) => s.id)).toContain("q1");
    expect(locked.randomLedger.all).toEqual(run(noQShips).randomLedger.all);
  });

  it("without the node, an armed merchant cruiser counts as an anti-submarine escort", () => {
    const locked = run(gated).randomLedger.all.filter((d) => d.reasonCode === "SUBMARINE_ATTACK");
    const plain = run(ungated).randomLedger.all.filter((d) => d.reasonCode === "SUBMARINE_ATTACK");
    expect(locked[0]?.inputHash).not.toBe(plain[0]?.inputHash);
  });

  it("with the node discovered, behaves as the ungated Q-ship rules", () => {
    const unlocked = run(gated, researchWith({ completed: [], discovered: [TECH] }));
    expect(lossDraws(unlocked).length).toBeGreaterThan(0);
    expect(unlocked.randomLedger.all).toEqual(run(ungated).randomLedger.all);
    expect(gbrShips(unlocked.finalSnapshot).map((s) => s.id)).not.toContain("q1");
  });

  it("with the node completed in the technology list, behaves as the ungated Q-ship rules", () => {
    const unlocked = run(gated, researchWith({ completed: [TECH], discovered: [] }));
    expect(unlocked.randomLedger.all).toEqual(run(ungated).randomLedger.all);
  });

  it("ignores a node that is in the list but not completed", () => {
    const pending = researchWith({ completed: [], discovered: [] });
    const research = pending.research;
    if (research === undefined) throw new Error("fixture");
    const inProgress = {
      research: {
        ...research,
        technologies: [{ techId: TECH, investedPoints: SafeInt(5), completed: false }],
      },
    };
    expect(run(gated, inProgress).randomLedger.all).toEqual(run(noQShips).randomLedger.all);
  });

  it("leaves rules with no gating id ungated for a nation with no research", () => {
    expect(lossDraws(run(ungated)).length).toBeGreaterThan(0);
  });
});
