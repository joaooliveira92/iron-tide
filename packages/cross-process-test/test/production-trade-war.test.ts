import type { CampaignSnapshot, CompiledDesignVersion, WarDeclaration } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor, type MonthResult } from "@bluewave/phase-engine";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";
import { fleetManagementOptions } from "../src/replay-corpus/corpus.js";

const PLAYER = "germany";
const ATTACKER = "france";
const MONTHS = 12;
const SUB_DESIGN = "w1-submarine";
const ESCORT_DESIGN = "w1-asw-escort";

const { state } = compileProductionCampaign();
const options = fleetManagementOptions(PLAYER);
const rules = options.tradeProtection!;

const war: WarDeclaration = {
  id: "war-trade-war-1",
  attackerSideId: "side-a",
  defenderSideId: "side-d",
  attackerSideMembers: [ATTACKER],
  defenderSideMembers: [PLAYER],
  attackerWarScore: 0,
  defenderWarScore: 0,
  attackerId: ATTACKER,
  defenderId: PLAYER,
  startDate: "1880-01",
  status: "ACTIVE",
};

const baseDesign = [...state.snapshot.designs.values()].find((design) =>
  rules.contributingHullTypes.includes(design.hullType),
)!;

const designs = new Map(state.snapshot.designs);
designs.set(SUB_DESIGN, {
  ...baseDesign,
  designVersionId: SUB_DESIGN,
  hullType: rules.submarineThreat!.hullType,
} as CompiledDesignVersion);
designs.set(ESCORT_DESIGN, {
  ...baseDesign,
  designVersionId: ESCORT_DESIGN,
  capabilities: [{ kind: "asw_attack", level: 3 }],
} as CompiledDesignVersion);

function retarget(
  from: CampaignSnapshot,
  nationId: string,
  count: number,
  change: (index: number) => Record<string, unknown>,
): CampaignSnapshot {
  const nation = from.nations.get(nationId)!;
  let index = 0;
  const nations = new Map(from.nations);
  nations.set(nationId, {
    ...nation,
    fleets: nation.fleets.map((fleet) => ({
      ...fleet,
      ships: fleet.ships.map((ship) =>
        ship.readiness === "ACTIVE" && index < count ? { ...ship, ...change(index++) } : ship,
      ),
    })),
  });
  return { ...from, nations };
}

function scenario(policy: "UNRESTRICTED" | "PRIZE_RULES"): CampaignSnapshot {
  const base: CampaignSnapshot = {
    ...state.snapshot,
    designs,
    wars: { ...state.snapshot.wars, wars: [war] },
  };
  const withBoats = retarget(base, ATTACKER, 6, () => ({ designVersionId: SUB_DESIGN }));
  const withEscorts = retarget(withBoats, PLAYER, 2, () => ({
    designVersionId: ESCORT_DESIGN,
    stationAssignment: "TRADE_PROTECTION",
  }));
  const nations = new Map(withEscorts.nations);
  nations.set(ATTACKER, { ...nations.get(ATTACKER)!, submarinePolicy: policy });
  return { ...withEscorts, nations };
}

function runMonths(from: CampaignSnapshot): MonthResult[] {
  const results: MonthResult[] = [];
  let snapshot = from;
  for (let month = 1; month <= MONTHS; month += 1) {
    const result = new MonthExecutor().execute(
      snapshot,
      [],
      `production-trade-war-${String(month)}`,
      new DiagnosticCollector(),
      undefined,
      { ...options, playerNationId: PLAYER },
    );
    results.push(result);
    snapshot = {
      ...result.finalSnapshot,
      turnNumber: SafeInt.add(result.finalSnapshot.turnNumber, SafeInt.ONE),
    };
  }
  return results;
}

const draws = (results: readonly MonthResult[], reason: string) =>
  results.flatMap((result) => result.randomLedger.all.filter((d) => d.reasonCode === reason));

const fleetIds = (result: MonthResult, nationId: string): string[] =>
  result.finalSnapshot.nations
    .get(nationId)!
    .fleets.flatMap((fleet) => fleet.ships)
    .map((ship) => ship.id);

describe("1880 production trade war over a compiled campaign year (#1014)", () => {
  const unrestricted = runMonths(scenario("UNRESTRICTED"));
  const prize = runMonths(scenario("PRIZE_RULES"));

  it("adds the enemy submarine term to the player's recorded quota", () => {
    const assessed = unrestricted[0]!.finalSnapshot.nations.get(PLAYER)!.tradeProtection!;
    expect(assessed.quota).toBeGreaterThanOrEqual(2);
    expect(assessed.assigned).toBeGreaterThan(0);
  });

  it("records submarine attacks and the patrol picks that drive the counter-attack", () => {
    const attacks = draws(unrestricted, "SUBMARINE_ATTACK");
    expect(attacks.some((d) => d.outcome === "HIT")).toBe(true);
    const picks = draws(unrestricted, "SUBMARINE_COUNTER_PICK");
    expect(picks.length).toBe(attacks.filter((d) => d.outcome === "HIT").length);
    expect(draws(unrestricted, "SUBMARINE_COUNTER_ATTACK").length).toBe(picks.length);
  });

  it("removes every boat a counter-attack sank from the attacker's fleet", () => {
    const sunk = unrestricted.flatMap((result, index) =>
      result.randomLedger.all
        .filter((d) => d.reasonCode === "SUBMARINE_COUNTER_ATTACK" && d.outcome === "SUNK")
        .map((d) => ({ index, boat: d.entityKey.split("/")[2]! })),
    );
    expect(sunk.length).toBeGreaterThan(0);
    for (const { index, boat } of sunk) {
      expect(fleetIds(unrestricted[index]!, ATTACKER)).not.toContain(boat);
    }
  });

  it("books a trade-loss unrest rise for every landed unrestricted attack", () => {
    const rise = (results: readonly MonthResult[]) =>
      results
        .flatMap((result) => result.eventLedger.all)
        .filter(
          (event) =>
            event.eventType === "UnrestChanged" &&
            (event.body as { nationId: string; reasonCode: string }).nationId === PLAYER &&
            (event.body as { reasonCode: string }).reasonCode === "TRADE_LOSS",
        )
        .reduce((sum, event) => sum + Number((event.body as { delta: number }).delta), 0);
    const hits = draws(unrestricted, "SUBMARINE_ATTACK").filter((d) => d.outcome === "HIT").length;
    expect(hits).toBeGreaterThan(0);
    expect(rise(unrestricted)).toBeGreaterThanOrEqual(hits);
    const prizeHits = draws(prize, "SUBMARINE_ATTACK").filter((d) => d.outcome === "HIT").length;
    expect(rise(prize)).toBeLessThan(prizeHits + 1);
  });

  it("is byte-identical for the same seeds", () => {
    const again = runMonths(scenario("UNRESTRICTED"));
    expect(again.map((r) => r.randomLedger.all)).toEqual(
      unrestricted.map((r) => r.randomLedger.all),
    );
  });
});
