import type { CampaignSnapshot, Ship } from "@bluewave/campaign";
import type { TradeProtectionRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import {
  TRADE_RULES,
  gbrShips,
  runTrade,
  tradeDesign,
  tradeShip,
  tradeSnapshot,
} from "./fixtures/trade-protection.js";

const threat = {
  hullType: "submarine",
  quotaPerBoatBp: 5000,
  attackBp: 10_000,
  lossPerHitBp: 700,
  blockadeReductionBp: 9999,
  qShipReductionBp: 5000,
};

const rulesWith = (
  qShipLoss?: { sunkBp: number; revealedBp: number },
  qShipReductionBp = threat.qShipReductionBp,
): TradeProtectionRules => ({
  ...TRADE_RULES,
  submarineThreat:
    qShipLoss === undefined
      ? { ...threat, qShipReductionBp }
      : { ...threat, qShipReductionBp, qShipLoss },
});

const DESIGNS = [
  tradeDesign("d-dd", "destroyer"),
  tradeDesign("d-ss", "submarine"),
  tradeDesign("d-amc", "armed_merchant_cruiser"),
];

const sub = (id: string) => tradeShip(id, "d-ss", {}, "FRA");
const q = (id: string): Ship => tradeShip(id, "d-amc", { stationAssignment: "TRADE_PROTECTION" });
const escort = tradeShip("e1", "d-dd", { stationAssignment: "TRADE_PROTECTION" });

const snapshot = (gbr: Ship[], boats: Ship[]): CampaignSnapshot =>
  tradeSnapshot({
    gbrShips: gbr,
    frashipsRaiders: boats,
    designs: DESIGNS,
    fra: { submarinePolicy: "PRIZE_RULES" },
  });

const lossDraws = (result: ReturnType<typeof runTrade>) =>
  result.randomLedger.all.filter((d) => d.reasonCode === "SUBMARINE_QSHIP_LOSS");

const attackDraws = (result: ReturnType<typeof runTrade>) =>
  result.randomLedger.all.filter((d) => d.reasonCode === "SUBMARINE_ATTACK");

const ids = (s: CampaignSnapshot) => gbrShips(s).map((ship) => ship.id);

describe("#1098: Q-ship sunk or revealed draw", () => {
  it("sinks the Q-ship that a landed attack draws when the sunk share is certain", () => {
    const result = runTrade(
      snapshot([escort, q("q1")], [sub("s1")]),
      [],
      rulesWith({ sunkBp: 10_000, revealedBp: 0 }),
    );
    const hits = attackDraws(result).filter((d) => d.outcome === "HIT");
    expect(hits.length).toBeGreaterThan(0);
    expect(lossDraws(result)).toHaveLength(hits.length);
    expect(lossDraws(result).every((d) => d.outcome === "SUNK")).toBe(true);
    expect(ids(result.finalSnapshot)).not.toContain("q1");
    expect(ids(result.finalSnapshot)).toContain("e1");
  });

  it("sinks the Q-ship first in id order when one attack lands", () => {
    const result = runTrade(
      snapshot([escort, q("q2"), q("q1")], [sub("s1")]),
      [],
      rulesWith({ sunkBp: 10_000, revealedBp: 0 }, 0),
    );
    expect(lossDraws(result).map((d) => d.outcome)).toEqual(["SUNK"]);
    expect(ids(result.finalSnapshot).filter((id) => id.startsWith("q"))).toEqual(["q2"]);
  });

  it("sinks no more Q-ships than exist when every attack lands", () => {
    const result = runTrade(
      snapshot([escort, q("q2"), q("q1")], [sub("s1"), sub("s2"), sub("s3")]),
      [],
      rulesWith({ sunkBp: 10_000, revealedBp: 0 }, 0),
    );
    expect(attackDraws(result).map((d) => d.outcome)).toEqual(["HIT", "HIT", "HIT"]);
    expect(lossDraws(result).map((d) => d.outcome)).toEqual(["SUNK", "SUNK"]);
    expect(ids(result.finalSnapshot).filter((id) => id.startsWith("q"))).toEqual([]);
  });

  it("keeps a revealed Q-ship but drops its reduction for the later boats that month", () => {
    const withoutQ = runTrade(snapshot([escort], [sub("s1"), sub("s2")]), [], rulesWith());
    const revealed = runTrade(
      snapshot([escort, q("q1")], [sub("s1"), sub("s2")]),
      [],
      rulesWith({ sunkBp: 0, revealedBp: 10_000 }),
    );
    expect(ids(revealed.finalSnapshot)).toContain("q1");
    const first = attackDraws(revealed)[0];
    const second = attackDraws(revealed)[1];
    const plain = attackDraws(withoutQ);
    expect(first?.inputHash).not.toBe(plain[0]?.inputHash);
    expect(first?.outcome).toBe("HIT");
    expect(lossDraws(revealed).map((d) => d.outcome)).toEqual(["REVEALED"]);
    expect(second?.inputHash).toBe(plain[1]?.inputHash);
  });

  it("does not draw, remove or shift anything without the block", () => {
    const fleet = () => snapshot([escort, q("q1")], [sub("s1")]);
    const result = runTrade(fleet(), [], rulesWith());
    const withBlock = runTrade(fleet(), [], rulesWith({ sunkBp: 0, revealedBp: 0 }));
    expect(lossDraws(result)).toEqual([]);
    expect(ids(result.finalSnapshot)).toContain("q1");
    expect(result.randomLedger.all).toEqual(
      withBlock.randomLedger.all.filter((d) => d.reasonCode !== "SUBMARINE_QSHIP_LOSS"),
    );
  });

  it("does not draw without a Q-ship on trade protection duty", () => {
    const result = runTrade(
      snapshot([escort, tradeShip("q1", "d-amc")], [sub("s1")]),
      [],
      rulesWith({ sunkBp: 10_000, revealedBp: 0 }),
    );
    expect(lossDraws(result)).toEqual([]);
    expect(ids(result.finalSnapshot)).toContain("q1");
  });

  it("repeats byte for byte for the same seed", () => {
    const run = () =>
      runTrade(
        snapshot([escort, q("q1"), q("q2")], [sub("s1"), sub("s2")]),
        [],
        rulesWith({ sunkBp: 3000, revealedBp: 3000 }),
      );
    expect(run().randomLedger.all).toEqual(run().randomLedger.all);
    expect(ids(run().finalSnapshot)).toEqual(ids(run().finalSnapshot));
  });
});
