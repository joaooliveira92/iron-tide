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

const rulesWith = (qShipLoss?: { sunkBp: number; revealedBp: number }): TradeProtectionRules => ({
  ...TRADE_RULES,
  submarineThreat: qShipLoss === undefined ? threat : { ...threat, qShipLoss },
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
  tradeSnapshot({ gbrShips: gbr, frashipsRaiders: boats, designs: DESIGNS });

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

  it("sinks one Q-ship per drawn loss in id order and no more than exist", () => {
    const result = runTrade(
      snapshot([escort, q("q2"), q("q1")], [sub("s1"), sub("s2"), sub("s3")]),
      [],
      rulesWith({ sunkBp: 10_000, revealedBp: 0 }),
    );
    const survivors = ids(result.finalSnapshot).filter((id) => id.startsWith("q"));
    const sunk = lossDraws(result).filter((d) => d.outcome === "SUNK").length;
    expect(sunk).toBe(Math.min(2, sunk));
    expect(survivors).toHaveLength(2 - sunk);
    if (sunk === 1) expect(survivors).toEqual(["q2"]);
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
    if (first?.outcome === "HIT") {
      expect(lossDraws(revealed)[0]?.outcome).toBe("REVEALED");
      expect(second?.inputHash).toBe(plain[1]?.inputHash);
    }
  });

  it("does not draw or remove anything without the block", () => {
    const result = runTrade(snapshot([escort, q("q1")], [sub("s1")]), [], rulesWith());
    expect(lossDraws(result)).toEqual([]);
    expect(ids(result.finalSnapshot)).toContain("q1");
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
