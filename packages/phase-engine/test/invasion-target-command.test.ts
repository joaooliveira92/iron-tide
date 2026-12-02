import type { CampaignSnapshot } from "@bluewave/campaign";
import type { CommandBody } from "@bluewave/commands";
import { SafeInt } from "@bluewave/contracts";
import type { InvasionRules } from "@bluewave/content-schema";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";
import { MonthExecutor } from "../src/index.js";
import { cloneSnapshot } from "../src/snapshotClone.js";
import { tradeEnvelope, tradeShip, tradeSnapshot } from "./fixtures/trade-protection.js";

const RULES: InvasionRules = {
  sectionVersion: 1,
  routeDistanceUnit: "km",
  defaultRangeNm: 1000,
  modifiers: {
    amphibiousPerTechBp: 500,
    globalNavalPowerBp: 2500,
    surpriseAttackBp: 1500,
    surpriseAttackWindowMonths: 12,
    blockadeReductionBp: 3000,
  },
  homeAreaProtected: true,
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "fixture",
  },
};

function snapshot(leg = 921): CampaignSnapshot {
  const base = tradeSnapshot({ gbrShips: [tradeShip("a", "d-dd")] });
  const nations = new Map(base.nations);
  nations.set("FRA", { ...nations.get("FRA")!, homeAreaId: "fra_home" });
  return {
    ...base,
    nations,
    world: {
      areas: [
        { id: "gbr_home", name: "GBR", type: "coastal", controller: "GBR" },
        { id: "sea_a", name: "A", type: "sea" },
        { id: "fra_colony", name: "Colony", type: "coastal", controller: "FRA" },
        { id: "fra_home", name: "France", type: "coastal", controller: "FRA" },
      ],
      routes: [
        { id: "r1", from: "gbr_home", to: "sea_a", type: "sea", distance: SafeInt(leg) },
        { id: "r2", from: "sea_a", to: "fra_colony", type: "sea", distance: SafeInt(leg + 10) },
        { id: "r3", from: "sea_a", to: "fra_home", type: "sea", distance: SafeInt(10) },
      ],
      ports: [
        {
          id: "p1",
          name: "Portsmouth",
          areaId: "gbr_home",
          nationId: "GBR",
          level: SafeInt(1),
        },
      ],
      possessions: [
        { id: "poss_gbr", nationId: "GBR", areaId: "gbr_home" },
        { id: "poss_fra_colony", nationId: "FRA", areaId: "fra_colony" },
        { id: "poss_fra_home", nationId: "FRA", areaId: "fra_home" },
      ],
    },
    wars: {
      ...base.wars,
      wars: base.wars.wars.map((war) => ({ ...war, attackerId: "GBR", defenderId: "FRA" })),
    },
  };
}

function atWar(from: CampaignSnapshot): CampaignSnapshot {
  return {
    ...from,
    wars: {
      ...from.wars,
      wars: from.wars.wars.map((war) => ({
        ...war,
        attackerSideMembers: ["GBR"],
        defenderSideMembers: ["FRA"],
      })),
    },
  };
}

function run(
  from: CampaignSnapshot,
  commands: CommandBody[],
  rules: InvasionRules | null = RULES,
  seed = "invasion-seed",
) {
  const collector = new DiagnosticCollector();
  const result = new MonthExecutor().execute(
    from,
    commands.map((body) => tradeEnvelope(body, from)),
    seed,
    collector,
    undefined,
    rules === null ? { playerNationId: "GBR" } : { playerNationId: "GBR", invasion: rules },
  );
  return Object.assign(result, { collector });
}

const select = (areaId: string, nationId = "GBR", warId = "w1") =>
  ({ type: "SelectInvasionTarget", nationId, warId, areaId }) as CommandBody;
const cancel = (warId = "w1", nationId = "GBR") =>
  ({ type: "CancelInvasionTarget", nationId, warId }) as CommandBody;
const codes = (r: ReturnType<typeof run>) => r.collector.all.map((d) => d.code as string);
const targetsOf = (s: CampaignSnapshot) => s.wars.invasionTargets;
const hash = (s: CampaignSnapshot) => sha256Hex(canonicalSerialize(s));

describe("#1002: invasion target commands", () => {
  it("selects an in-range enemy area and records war, invader, area and month", () => {
    const result = run(atWar(snapshot()), [select("fra_colony")]);
    expect(codes(result)).toEqual([]);
    const targets = targetsOf(result.finalSnapshot)!;
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ warId: "w1", invaderId: "GBR", areaId: "fra_colony" });
    expect(targets[0]!.month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("replaces an earlier selection in the same war and cancels it back to the baseline", () => {
    const from = atWar(snapshot());
    const first = run(from, [select("fra_colony")]).finalSnapshot;
    const swapped = run(first, [select("fra_colony")]).finalSnapshot;
    expect(targetsOf(swapped)).toHaveLength(1);
    const cleared = run(first, [cancel()]);
    expect(cleared.finalSnapshot.wars).not.toHaveProperty("invasionTargets");
  });

  it("rejects a target beyond range with InvasionOutOfRange and stores nothing", () => {
    const result = run(atWar(snapshot(5000)), [select("fra_colony")]);
    expect(codes(result)).toContain("InvasionOutOfRange");
    expect(result.finalSnapshot.wars).not.toHaveProperty("invasionTargets");
  });

  it("rejects an invader that is not at war and an area that is not an enemy possession", () => {
    const from = atWar(snapshot());
    expect(codes(run(from, [select("fra_colony", "GBR", "w9")]))).toContain("InvasionNotAtWar");
    const peace = { ...from, wars: { ...from.wars, wars: [] } };
    expect(codes(run(peace, [select("fra_colony")]))).toContain("InvasionNotAtWar");
    expect(codes(run(from, [select("gbr_home")]))).toContain("InvasionTargetNotEnemy");
  });

  it("rejects a protected home area and accepts it when the protection is authored off", () => {
    const from = atWar(snapshot());
    const refused = run(from, [select("fra_home")]);
    expect(codes(refused)).toContain("InvasionTargetProtected");
    const open = run(from, [select("fra_home")], { ...RULES, homeAreaProtected: false });
    expect(targetsOf(open.finalSnapshot)?.[0]?.areaId).toBe("fra_home");
  });

  it("refuses to cancel when nothing is selected", () => {
    expect(codes(run(atWar(snapshot()), [cancel()]))).toContain("InvasionTargetMissing");
  });

  it("is dormant when the section is not authored", () => {
    const result = run(atWar(snapshot()), [select("fra_colony")], null);
    expect(codes(result)).toContain("INVASION_DORMANT");
    expect(result.finalSnapshot.wars).not.toHaveProperty("invasionTargets");
  });

  it("rejects an unknown nation at validation", () => {
    const result = run(atWar(snapshot()), [select("fra_colony", "XXX")]);
    const rejected = result.commandLedger.all.find((o) => o.type === "rejected");
    expect(rejected?.type === "rejected" && rejected.diagnostic.code).toBe("NATION_NOT_FOUND");
  });

  it("deep copies the selection on snapshot clone and leaves an absent field absent", () => {
    const selected = run(atWar(snapshot()), [select("fra_colony")]).finalSnapshot;
    const copy = cloneSnapshot(selected);
    expect(copy.wars.invasionTargets).toEqual(selected.wars.invasionTargets);
    expect(copy.wars.invasionTargets![0]).not.toBe(selected.wars.invasionTargets![0]);
    expect(hash(copy)).toBe(hash(selected));
    expect("invasionTargets" in cloneSnapshot(snapshot()).wars).toBe(false);
  });

  it("is byte-identical across runs and leaves the snapshot untouched without the command", () => {
    const from = atWar(snapshot());
    const a = run(from, [select("fra_colony")]);
    const b = run(from, [select("fra_colony")]);
    expect(hash(a.finalSnapshot)).toBe(hash(b.finalSnapshot));
    const idle = run(from, []);
    expect(idle.finalSnapshot.wars).not.toHaveProperty("invasionTargets");
    expect(hash(run(from, [], null).finalSnapshot)).toBe(hash(idle.finalSnapshot));
  });
});
