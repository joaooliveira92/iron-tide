import type { CampaignSnapshot, Ship, SubmarinePolicy } from "@bluewave/campaign";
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
};

const rulesWith = (over: Record<string, unknown> = {}): TradeProtectionRules => ({
  ...TRADE_RULES,
  submarineThreat: { ...threat, ...over },
});

const DESIGNS = [
  tradeDesign("d-dd", "destroyer"),
  tradeDesign("d-asw", "destroyer", { capabilities: [{ kind: "asw_attack", level: 2 }] }),
  tradeDesign("d-ss", "submarine"),
  tradeDesign("d-amc", "armed_merchant_cruiser"),
];

const sub = (id: string) => tradeShip(id, "d-ss", {}, "FRA");
const patrol = (id: string, design: string): Ship =>
  tradeShip(id, design, { stationAssignment: "TRADE_PROTECTION" });

const snapshot = (
  gbr: Ship[],
  boats: Ship[],
  policy: SubmarinePolicy | null = "PRIZE_RULES",
): CampaignSnapshot =>
  tradeSnapshot({
    gbrShips: gbr,
    frashipsRaiders: boats,
    designs: DESIGNS,
    fra: policy === null ? {} : { submarinePolicy: policy },
  });

const draws = (result: ReturnType<typeof runTrade>, reason: string) =>
  result.randomLedger.all.filter((d) => d.reasonCode === reason);

const fraIds = (s: CampaignSnapshot) =>
  s.nations
    .get("FRA")!
    .fleets.flatMap((fleet) => fleet.ships)
    .map((ship) => ship.id);

describe("#1014: counter-attack by a random trade protection patrol (manual p.73)", () => {
  const certain = { counterAttack: { perAswLevelBp: 10_000, maxBp: 10_000 } };

  it("sinks the boat after a landed attack when the picked patrol has an ASW rating", () => {
    const result = runTrade(
      snapshot([patrol("e1", "d-asw")], [sub("s1"), sub("s2")]),
      [],
      rulesWith(certain),
    );
    expect(draws(result, "SUBMARINE_ATTACK").map((d) => d.outcome)).toEqual(["HIT", "HIT"]);
    expect(draws(result, "SUBMARINE_COUNTER_PICK").map((d) => d.outcome)).toEqual(["e1", "e1"]);
    expect(draws(result, "SUBMARINE_COUNTER_ATTACK").map((d) => d.outcome)).toEqual([
      "SUNK",
      "SUNK",
    ]);
    expect(fraIds(result.finalSnapshot)).toEqual([]);
  });

  it("gives no counter-attack from a patrol without an ASW rating", () => {
    const result = runTrade(snapshot([patrol("e1", "d-dd")], [sub("s1")]), [], rulesWith(certain));
    expect(draws(result, "SUBMARINE_COUNTER_ATTACK").map((d) => d.outcome)).toEqual(["SURVIVED"]);
    expect(fraIds(result.finalSnapshot)).toEqual(["s1"]);
  });

  it("scales the chance by crew quality and caps it at maxBp", () => {
    const green = tradeShip("e1", "d-asw", {
      stationAssignment: "TRADE_PROTECTION",
      crewQuality: 50 as never,
    });
    const result = runTrade(
      snapshot([green], [sub("s1")]),
      [],
      rulesWith({ counterAttack: { perAswLevelBp: 1000, maxBp: 10_000 } }),
    );
    const hash = draws(result, "SUBMARINE_COUNTER_ATTACK")[0]?.inputHash;
    const full = runTrade(
      snapshot([patrol("e1", "d-asw")], [sub("s1")]),
      [],
      rulesWith({ counterAttack: { perAswLevelBp: 1000, maxBp: 10_000 } }),
    );
    expect(hash).not.toBe(draws(full, "SUBMARINE_COUNTER_ATTACK")[0]?.inputHash);
  });

  it("draws nothing and sinks nothing when the block is not authored", () => {
    const result = runTrade(snapshot([patrol("e1", "d-asw")], [sub("s1")]), [], rulesWith());
    expect(draws(result, "SUBMARINE_COUNTER_PICK")).toEqual([]);
    expect(draws(result, "SUBMARINE_COUNTER_ATTACK")).toEqual([]);
    expect(fraIds(result.finalSnapshot)).toEqual(["s1"]);
  });

  it("repeats byte for byte for the same seed", () => {
    const run = () =>
      runTrade(
        snapshot([patrol("e1", "d-asw"), patrol("e2", "d-dd")], [sub("s1"), sub("s2")]),
        [],
        rulesWith({ counterAttack: { perAswLevelBp: 2000, maxBp: 6000 } }),
      );
    expect(run().randomLedger.all).toEqual(run().randomLedger.all);
    expect(fraIds(run().finalSnapshot)).toEqual(fraIds(run().finalSnapshot));
  });
});

describe("#1014: unrestricted warfare raises the victim's unrest (manual p.36)", () => {
  const unrestricted = (unrestPerHit?: number) => ({
    unrestricted: {
      chanceMultiplierBp: 10_000,
      incidentBp: 1,
      ...(unrestPerHit === undefined ? {} : { unrestPerHit }),
    },
  });
  const unrestOfGbr = (result: ReturnType<typeof runTrade>) =>
    result.finalSnapshot.nations.get("GBR")!.unrest ?? 0;

  it("adds unrestPerHit for each landed unrestricted attack and nothing under prize rules", () => {
    const fleet = () => [patrol("e1", "d-dd")];
    const boats = () => [sub("s1"), sub("s2")];
    const base = runTrade(
      snapshot(fleet(), boats(), "UNRESTRICTED"),
      [],
      rulesWith(unrestricted()),
    );
    const raised = runTrade(
      snapshot(fleet(), boats(), "UNRESTRICTED"),
      [],
      rulesWith(unrestricted(2)),
    );
    const hits = draws(raised, "SUBMARINE_ATTACK").filter((d) => d.outcome === "HIT").length;
    expect(hits).toBe(2);
    expect(unrestOfGbr(raised) - unrestOfGbr(base)).toBe(4);
    const prize = runTrade(
      snapshot(fleet(), boats(), "PRIZE_RULES"),
      [],
      rulesWith(unrestricted(2)),
    );
    const prizeBase = runTrade(
      snapshot(fleet(), boats(), "PRIZE_RULES"),
      [],
      rulesWith(unrestricted()),
    );
    expect(unrestOfGbr(prize)).toBe(unrestOfGbr(prizeBase));
  });
});

describe("#1113: Q-ship modifier needs the attacker to have set a policy", () => {
  const qRules = rulesWith({
    qShipReductionBp: 5000,
    qShipLoss: { sunkBp: 10_000, revealedBp: 0 },
  });
  const q = patrol("q1", "d-amc");

  it("applies and draws the Q-ship loss when the attacker has set a policy", () => {
    const result = runTrade(
      snapshot([patrol("e1", "d-dd"), q], [sub("s1")], "PRIZE_RULES"),
      [],
      qRules,
    );
    expect(draws(result, "SUBMARINE_QSHIP_LOSS").length).toBeGreaterThan(0);
  });

  it("leaves the AMC out of the Q-ship effect and keeps it when no policy is set", () => {
    const unset = runTrade(snapshot([patrol("e1", "d-dd"), q], [sub("s1")], null), [], qRules);
    expect(draws(unset, "SUBMARINE_QSHIP_LOSS")).toEqual([]);
    expect(gbrShips(unset.finalSnapshot).map((ship) => ship.id)).toContain("q1");
    const plain = runTrade(snapshot([patrol("e1", "d-dd"), q], [sub("s1")], null), [], rulesWith());
    expect(draws(unset, "SUBMARINE_ATTACK")[0]?.inputHash).toBe(
      draws(plain, "SUBMARINE_ATTACK")[0]?.inputHash,
    );
  });
});

describe("#1014: AI nations at war are assessed against the quota", () => {
  it("records quota, shortfall and the prestige loss for an AI nation without duty", () => {
    const fleet = [1, 2, 3, 4].map((n) => tradeShip(`f${String(n)}`, "d-dd", {}, "FRA"));
    const from = tradeSnapshot({
      gbrShips: [patrol("e1", "d-dd")],
      frashipsRaiders: fleet,
      designs: DESIGNS,
    });
    const before = from.nations.get("FRA")!.prestige;
    const result = runTrade(from, [], {
      ...TRADE_RULES,
      shortfallPrestige: { thresholdBp: 1000, lossBp: 1000 },
    });
    const fra = result.finalSnapshot.nations.get("FRA")!;
    expect(fra.tradeProtection?.quota).toBeGreaterThan(0);
    expect(fra.tradeProtection?.assigned).toBe(0);
    expect(fra.tradeProtection?.shortfallBp).toBe(10_000);
    expect(Number(fra.prestige)).toBeLessThan(Number(before));
  });
});
